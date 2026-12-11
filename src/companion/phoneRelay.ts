import type { Domain } from '../domain/types'
import { loadHistory, saveConversation, type CompanionConversation, type CompanionTurn, type Waiting } from './companionStore'
import { newId } from '../format'
import { withHandOffs, type HandOff } from './handOff'
import { sealed, type RelaySigner } from './relaySigning'

/**
 * The work chat away from the work pc. The phone cannot reach the bridge, so each message is left as a file in
 * the app's folder on work OneDrive (`relay/in`), the bridge answers it with the same Claude Code the chat on
 * the pc uses, and the answer comes back as a file beside it (`relay/out`). Work words go to work OneDrive and
 * the work pc and nowhere else: never the personal key, Jev or the personal account.
 *
 * The answer comes when the pc gets to it, a minute or a weekend later, so nothing here waits on it. A message
 * is marked as waiting on its thread, more can be typed behind it, and answers are collected whenever the chat
 * is looked at. The bridge's half is work/bridge/phone-relay.ps1.
 *
 * Work OneDrive is not proof of who wrote a file, so every message is signed by this phone's key and the pc answers
 * only a phone it has let in (relaySigning.ts). The rules the chat is started with are the pc's own: a message
 * carries its words and the plan as it is now, never a prompt.
 */
export type RelayFiles = {
  readJson<T>(path: string): Promise<T | undefined>
  writeJson(path: string, value: unknown): Promise<void>
}

export type RelayRequest = { id: string; at: string; thread: string; text: string; /** The plan as it is now, for a new thread's first message (`buildWorkPrompt`). */ context?: string; model?: string; effort?: string; /** A job he approved for a Claude Code session on the pc (handOff.ts). It is started, not answered by the chat, and its answer is what the session came to. */ handOff?: HandOff }
export type RelayReply = { id?: string; text?: string; isError?: boolean; journal?: boolean; /** The pc has not let this phone in, or no longer does. */ unpaired?: boolean }

/** A message nobody answered in this long was dropped by the bridge with its file, so the phone stops waiting too. */
export const relayGiveUpMs = 7 * 24 * 60 * 60_000

/**
 * How long to leave between looks for an answer. The pc answers most messages within half a minute, so a message
 * just sent is asked after every two seconds; one that has waited longer is on a pc that is off or busy.
 */
export function relayLookMs(history: { waiting?: Waiting[] }[], now = Date.now()): number {
  const newest = Math.max(...history.flatMap((item) => (item.waiting ?? []).map((waiting) => Date.parse(waiting.at))))
  return now - newest < 2 * 60_000 ? 2000 : 8000
}

/** Named by its time first, so the bridge answers them in the order they were typed. */
export function relayName(waiting: Waiting): string {
  return `${waiting.at.replace(/[-:.]/g, '')}_${waiting.id}.json`
}

export async function postRelay(files: RelayFiles, request: RelayRequest, signer: RelaySigner): Promise<void> {
  await files.writeJson(`relay/in/${relayName(request)}`, await sealed(signer, request))
}

export async function readRelay(files: RelayFiles, waiting: Waiting): Promise<RelayReply | undefined> {
  return await files.readJson<RelayReply>(`relay/out/${relayName(waiting)}`)
}

/** The answer goes under the message it answers, not at the end: more may have been typed since. */
export function withReply(conversation: CompanionConversation, waiting: Waiting, turn: CompanionTurn): CompanionConversation {
  const asked = conversation.turns.findIndex((item) => item.relayId === waiting.id)
  const at = asked < 0 ? conversation.turns.length : asked + 1
  const left = (conversation.waiting ?? []).filter((item) => item.id !== waiting.id)
  const { waiting: _was, ...rest } = conversation
  return { ...rest, turns: [...conversation.turns.slice(0, at), turn, ...conversation.turns.slice(at)], ...(left.length ? { waiting: left } : {}) }
}

/**
 * Looks for the answer to every message still waiting, in every thread, and saves the ones that came.
 * A thread's messages are answered in order, so only its oldest is asked after. Says whether the pc turned one away
 * because it has not let this phone in.
 */
export async function collectReplies(files: RelayFiles, domain: Domain, onChange: (conversation: CompanionConversation) => void = () => {}, now = Date.now(), store?: Parameters<typeof loadHistory>[1]): Promise<{ unpaired: boolean }> {
  return await collectWith((waiting) => readRelay(files, waiting), domain, onChange, now, store)
}

/** The same, wherever the answers are read from: work onedrive on the phone, the bridge itself for a hand-off made at the desk. */
export async function collectWith(read: (waiting: Waiting) => Promise<RelayReply | undefined>, domain: Domain, onChange: (conversation: CompanionConversation) => void = () => {}, now = Date.now(), store?: Parameters<typeof loadHistory>[1]): Promise<{ unpaired: boolean }> {
  let unpaired = false
  const history = () => store ? loadHistory(domain, store) : loadHistory(domain)
  for (const { id } of history().filter((item) => item.waiting?.length)) {
    for (;;) {
      const waiting = history().find((item) => item.id === id)?.waiting?.[0]
      if (!waiting) break
      const reply = await read(waiting)
      if (reply?.unpaired) unpaired = true
      const at = new Date(now).toISOString()
      // A job the reply hands to claude code on the pc becomes a card, as it does at the desk.
      const said = reply && !reply.isError ? withHandOffs(reply.text ?? '', () => newId('handoff')) : undefined
      const turn: CompanionTurn | undefined = reply
        ? { role: 'assistant', text: (said ? said.text : reply.text?.trim()) || (said?.actions.length ? '' : 'done'), at, ...(reply.isError ? { error: true } : {}), ...(said?.actions.length ? { actions: said.actions } : {}) }
        : now - Date.parse(waiting.at) > relayGiveUpMs ? { role: 'assistant', text: 'the work pc never answered', at, error: true } : undefined
      if (!turn) break
      // More may have been typed while the answer was fetched, so it goes onto the thread as it is now.
      const current = history().find((item) => item.id === id)
      if (!current?.waiting?.some((item) => item.id === waiting.id)) break
      const next = withReply(current, waiting, turn)
      if (store) saveConversation(domain, next, store)
      else saveConversation(domain, next)
      onChange(next)
    }
  }
  return { unpaired }
}

type PhoneChat = { id: string; sessionId: string; turns: { role: 'user' | 'assistant'; text: string; at: string }[] }

/**
 * On the work pc: the phone's threads among the ones kept here, so one can be carried on at the desk. Each is the
 * same Claude Code session the bridge answered the phone from. Of two copies of a thread, the one said in last is shown.
 */
export function withPhoneChats(local: CompanionConversation[], phone: PhoneChat[]): CompanionConversation[] {
  const last = (item: { turns: { at: string }[] }) => item.turns[item.turns.length - 1]?.at ?? ''
  const merged = new Map(local.map((item) => [item.id, item]))
  for (const chat of phone) {
    if (!chat.id || !chat.sessionId || !Array.isArray(chat.turns) || !chat.turns.length) continue
    const mine = merged.get(chat.id)
    if (mine && last(mine) >= last(chat)) continue
    merged.set(chat.id, { version: 1, id: chat.id, sessionId: chat.sessionId, turns: chat.turns.map((turn) => ({ role: turn.role, text: String(turn.text ?? ''), at: turn.at })) })
  }
  return [...merged.values()].sort((a, b) => last(b).localeCompare(last(a)))
}
