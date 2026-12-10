import { noteDevice } from '../deviceLog'
import { AnthropicError, type ChatClient, type MessagesRequest, type MessagesResponse } from './anthropicClient'
import { BridgeUnreachableError, type BridgeCompanionClient } from './bridgeCompanion'
import { hasFiles, parseReply, renderPrompt, renderSystem } from './bridgeModel'

/**
 * The work pc's Claude Code as the model for personal work in the background, from a device that cannot reach the
 * pc: task guesses, a task from an email, a look through the notes. It spares the personal key.
 *
 * A request is left as a file in the account's own app folder on personal OneDrive (`relay/in`). A my brain window
 * open on the work pc picks it up, asks the bridge's `/chat/model` (Claude Code as a bare model: no tools, no vault,
 * nothing kept), and leaves the answer beside it (`relay/out`). The bridge cannot sign in to the personal account
 * itself, so the window that is already signed in does the carrying.
 *
 * Only the model moves, as at the desk: every tool still runs on the device that asked. A file someone else left in
 * the folder gets words back and nothing else, and whoever can write there can already write settings.json. Personal
 * words never go by work OneDrive, and work words never come this way.
 *
 * It is slow, a quarter of a minute to a minute, so it is for work nobody is watching. The chat stays on the key.
 * When the pc is not answering, or does not in time, the request goes to the key if there is one.
 */
export type RelayStore = {
  readJson<T>(path: string): Promise<T | undefined>
  writeJson(path: string, value: unknown): Promise<void>
  listFiles(folder: string): Promise<string[]>
  deleteFile(path: string): Promise<void>
}

export type ModelAsk = { id: string; at: string; system: string; prompt: string; model?: string; effort?: string }
export type ModelAnswer = { id: string; result: string; isError: boolean }

const inFolder = 'relay/in'
const outFolder = 'relay/out'
/** The pc says it is answering by writing the time here. */
export const pcFile = 'relay/pc.json'
/** How often the pc says so, and how old its word may be before the pc is taken as away. */
export const beatMs = 2 * 60_000
export const pcFreshMs = 5 * 60_000
/** How long a request waits for the pc before it goes to the key, and how often it looks. */
export const askWaitMs = 2 * 60_000
export const askLookMs = 3000
/** How often the pc looks for a request. */
export const answerLookMs = 10_000
/** A request longer than this is not carried. */
export const askMaxChars = 600_000
/** After a look that failed (no connection, a sign-in that has run out) the pc waits this long, then twice as long, up to ten minutes. */
export const answerRetryMs = 60_000
/** What is left in the folder leaves after this long, answered or not. */
export const leftoverMs = 10 * 60_000

/** Named by its time first, so they are answered in the order they were asked and an old one can be told by its name. */
const fileName = (ask: Pick<ModelAsk, 'id' | 'at'>) => `${Date.parse(ask.at)}_${ask.id}.json`
const timeOf = (name: string) => Number(name.split('_')[0])

let store: RelayStore | undefined

/** The account's app folder, once the personal account is connected. Nothing is carried without it. */
export function setRelayStore(next: RelayStore | undefined): void {
  store = next
}

export function relayStore(): RelayStore | undefined {
  return store
}

/** Whether a window on the work pc said it was answering within the last few minutes. */
export async function pcAnswering(files: RelayStore, now = Date.now()): Promise<boolean> {
  const beat = await files.readJson<{ at?: string }>(pcFile)
  const at = Date.parse(beat?.at ?? '')
  return Number.isFinite(at) && now - at < pcFreshMs && at - now < pcFreshMs
}

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })

export class RelayModelClient implements ChatClient {
  constructor(
    private readonly files: RelayStore,
    /** The personal key, when there is one: for a photo or pdf, and for when the pc does not answer. */
    private readonly fallback?: ChatClient,
    private readonly now: () => number = () => Date.now(),
    private readonly wait: (ms: number) => Promise<void> = sleep,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async createMessage(request: MessagesRequest): Promise<MessagesResponse> {
    // Claude Code takes text only.
    if (hasFiles(request)) {
      if (this.fallback) return await this.fallback.createMessage(request)
      throw new AnthropicError(400, JSON.stringify({ error: 'a photo or pdf cannot go by the work pc' }), 'the work pc')
    }
    let answer: ModelAnswer | undefined
    let why = 'no answer'
    try {
      answer = await this.ask(request)
    } catch (error) {
      why = error instanceof Error ? error.name : 'failed'
    }
    if (answer && !answer.isError) return parseReply(answer.result)
    noteDevice('relay', answer ? 'pc answered with a failure' : 'pc did not answer', { kind: why }, true)
    if (this.fallback) return await this.fallback.createMessage(request)
    throw new AnthropicError(answer ? 502 : 504, JSON.stringify({ error: answer ? answer.result.slice(0, 300) : 'the work pc did not answer' }), 'the work pc')
  }

  private async ask(request: MessagesRequest): Promise<ModelAnswer | undefined> {
    const ask: ModelAsk = {
      id: this.newId(),
      at: new Date(this.now()).toISOString(),
      system: renderSystem(request),
      prompt: renderPrompt(request.messages),
      // Claude Code runs anthropic's models only.
      ...(/^claude/i.test(request.model) ? { model: request.model } : {}),
      ...(request.output_config?.effort ? { effort: request.output_config.effort } : {}),
    }
    if (ask.system.length + ask.prompt.length > askMaxChars) return undefined
    const name = fileName(ask)
    await this.files.writeJson(`${inFolder}/${name}`, ask)
    noteDevice('relay', 'asked the pc', { chars: ask.system.length + ask.prompt.length })
    const started = this.now()
    try {
      while (this.now() - started < askWaitMs) {
        await this.wait(askLookMs)
        const answer = await this.files.readJson<ModelAnswer>(`${outFolder}/${name}`).catch(() => undefined)
        if (answer && typeof answer.result === 'string') {
          noteDevice('relay', 'pc answered', { seconds: Math.round((this.now() - started) / 1000) })
          return answer
        }
      }
      return undefined
    } finally {
      // Nothing is left behind: not a request the pc would answer for nobody, and not an answer already read.
      await this.files.deleteFile(`${inFolder}/${name}`).catch(() => {})
      await this.files.deleteFile(`${outFolder}/${name}`).catch(() => {})
    }
  }
}

/**
 * On the work pc: answers what is waiting, oldest first, and clears what was left behind. Returns how many were
 * answered. A bridge that has gone away leaves the rest for the next look.
 */
export async function answerAsks(files: RelayStore, bridge: Pick<BridgeCompanionClient, 'model'>, now: () => number = () => Date.now(), sweep = true): Promise<number> {
  let answered = 0
  for (const name of (await files.listFiles(inFolder)).filter((item) => item.endsWith('.json')).sort()) {
    const path = `${inFolder}/${name}`
    // Whoever asked has stopped waiting.
    if (!(now() - timeOf(name) < askWaitMs)) {
      await files.deleteFile(path).catch(() => {})
      continue
    }
    const ask = await files.readJson<ModelAsk>(path).catch(() => undefined)
    if (!ask || typeof ask.system !== 'string' || typeof ask.prompt !== 'string' || !ask.prompt || fileName(ask) !== name) {
      await files.deleteFile(path).catch(() => {})
      continue
    }
    let answer: ModelAnswer
    if (ask.system.length + ask.prompt.length > askMaxChars) {
      answer = { id: ask.id, result: 'too long to carry', isError: true }
    } else {
      try {
        const reply = await bridge.model({ system: ask.system, prompt: ask.prompt, model: typeof ask.model === 'string' ? ask.model : undefined, effort: typeof ask.effort === 'string' ? ask.effort : undefined })
        answer = { id: ask.id, result: reply.result, isError: reply.isError }
      } catch (error) {
        if (error instanceof BridgeUnreachableError) return answered
        answer = { id: ask.id, result: 'the work pc could not answer', isError: true }
      }
    }
    await files.writeJson(`${outFolder}/${name}`, answer)
    await files.deleteFile(path).catch(() => {})
    answered += 1
  }
  if (!sweep) return answered
  for (const name of await files.listFiles(outFolder)) {
    if (!(now() - timeOf(name) < leftoverMs)) await files.deleteFile(`${outFolder}/${name}`).catch(() => {})
  }
  return answered
}

type Locks = { request(name: string, options: { signal: AbortSignal }, held: () => Promise<void>): Promise<unknown> }

/**
 * Answers for as long as this window is open, while the bridge is there. One window at a time: a second waits its
 * turn and takes over when the first closes. Returns what stops it.
 */
export function answerWhileOpen(files: RelayStore, bridge: Pick<BridgeCompanionClient, 'model'>, ready: () => Promise<boolean>, locks: Locks | undefined = typeof navigator === 'undefined' ? undefined : navigator.locks as unknown as Locks | undefined): () => void {
  const stop = new AbortController()
  const run = async () => {
    let beatAt = 0
    let failures = 0
    while (!stop.signal.aborted) {
      try {
        if (await ready()) {
          // Its word and the sweep of what was left behind go together, every couple of minutes.
          const due = Date.now() - beatAt >= beatMs
          if (due) {
            await files.writeJson(pcFile, { at: new Date().toISOString() })
            beatAt = Date.now()
          }
          const answered = await answerAsks(files, bridge, undefined, due)
          if (answered) noteDevice('relay', 'answered for another device', { count: answered })
        }
        failures = 0
      } catch (error) {
        // Written down once a stretch, and looked for less and less often while it lasts.
        if (!failures) noteDevice('relay', 'answering failed', { kind: error instanceof Error ? error.name : 'failed' }, true)
        failures += 1
      }
      const pause = failures ? Math.min(answerRetryMs * 2 ** (failures - 1), 10 * 60_000) : answerLookMs
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, pause)
        stop.signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
      })
    }
  }
  if (locks) void locks.request('my-brain.relay.answer', { signal: stop.signal }, run).catch(() => {})
  else void run()
  return () => stop.abort()
}
