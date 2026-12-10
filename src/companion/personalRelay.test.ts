import { describe, expect, it } from 'vitest'
import { AnthropicError, type ChatClient, type MessagesRequest } from './anthropicClient'
import { BridgeUnreachableError } from './bridgeCompanion'
import { RelayModelClient, answerAsks, askWaitMs, leftoverMs, pcAnswering, pcFile, pcFreshMs, type ModelAnswer, type ModelAsk, type RelayStore } from './personalRelay'
import { guessModel } from './taskGuesses'
import { defaultSettings } from '../settings'

/** The account's app folder, as a map. */
function folder(files: Record<string, unknown> = {}) {
  const store: RelayStore = {
    readJson: async <T>(path: string) => files[path] as T | undefined,
    writeJson: async (path, value) => { files[path] = value },
    listFiles: async (name) => Object.keys(files).filter((path) => path.startsWith(`${name}/`)).map((path) => path.slice(name.length + 1)),
    deleteFile: async (path) => { delete files[path] },
  }
  return { store, files }
}

const start = Date.parse('2026-12-10T15:00:00.000Z')
const request: MessagesRequest = { model: 'claude-haiku-5-5', system: 'sort these', messages: [{ role: 'user', content: 'buy milk' }], max_tokens: 100 }
const key = (said = 'from the key'): ChatClient & { asked: number } => {
  const self = { asked: 0, createMessage: async () => { self.asked += 1; return { id: 'k', content: [{ type: 'text' as const, text: said }], stop_reason: 'end_turn' as const } } }
  return self
}

/** A device asking, with a clock that only moves when it waits, and something to do at each look. */
function asker(files: Record<string, unknown>, store: RelayStore, fallback?: ChatClient, onLook: (name: string) => void = () => {}) {
  let now = start
  return new RelayModelClient(store, fallback, () => now, async (ms) => {
    now += ms
    const name = Object.keys(files).find((path) => path.startsWith('relay/in/'))
    if (name) onLook(name)
  }, () => 'ask1')
}

describe('personal background work by the work pc', () => {
  it('leaves the request in the account folder, takes the answer, and leaves nothing behind', async () => {
    const { store, files } = folder()
    let left: ModelAsk | undefined
    const client = asker(files, store, undefined, (name) => {
      left = files[name] as ModelAsk
      files[name.replace('/in/', '/out/')] = { id: 'ask1', result: JSON.stringify({ text: '15 minutes', tool_calls: [] }), isError: false } satisfies ModelAnswer
    })
    const reply = await client.createMessage(request)
    expect(reply.content).toEqual([{ type: 'text', text: '15 minutes' }])
    expect(left).toMatchObject({ id: 'ask1', at: '2026-12-10T15:00:00.000Z', model: 'claude-haiku-5-5', prompt: 'USER:\nbuy milk' })
    expect(left?.system).toContain('sort these')
    expect(Object.keys(files)).toEqual([])
  })

  it('goes to the key when the pc does not answer in time, and takes its request back', async () => {
    const { store, files } = folder()
    const mine = key()
    const reply = await asker(files, store, mine).createMessage(request)
    expect(reply.content).toEqual([{ type: 'text', text: 'from the key' }])
    expect(mine.asked).toBe(1)
    expect(Object.keys(files)).toEqual([])
  })

  it('goes to the key when claude on the pc failed', async () => {
    const { store, files } = folder()
    const mine = key()
    const client = asker(files, store, mine, (name) => { files[name.replace('/in/', '/out/')] = { id: 'ask1', result: 'claude is not on PATH', isError: true } })
    expect((await client.createMessage(request)).content).toEqual([{ type: 'text', text: 'from the key' }])
  })

  it('says the pc did not answer when there is no key to go to', async () => {
    const { store, files } = folder()
    const failed = await asker(files, store).createMessage(request).catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(AnthropicError)
    expect((failed as AnthropicError).message).toBe('the work pc returned 504')
  })

  it('never carries a photo or pdf: it goes to the key', async () => {
    const { store, files } = folder()
    const mine = key()
    const withPhoto: MessagesRequest = { ...request, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] }] }
    await asker(files, store, mine).createMessage(withPhoto)
    expect(mine.asked).toBe(1)
    expect(Object.keys(files)).toEqual([])
  })

  it('takes the pc as answering only while its word is fresh', async () => {
    const { store, files } = folder()
    expect(await pcAnswering(store, start)).toBe(false)
    files[pcFile] = { at: new Date(start - pcFreshMs + 1000).toISOString() }
    expect(await pcAnswering(store, start)).toBe(true)
    files[pcFile] = { at: new Date(start - pcFreshMs - 1000).toISOString() }
    expect(await pcAnswering(store, start)).toBe(false)
  })
})

describe('the work pc answering for the account', () => {
  const ask = (id: string, at: number): [string, ModelAsk] => [`relay/in/${at}_${id}.json`, { id, at: new Date(at).toISOString(), system: 'sys', prompt: `USER:\n${id}` }]

  it('answers what is waiting in order, with claude as a bare model, and clears the request', async () => {
    const { store, files } = folder(Object.fromEntries([ask('b', start - 1000), ask('a', start - 5000)]))
    const asked: string[] = []
    const answered = await answerAsks(store, { model: async ({ system, prompt }) => { asked.push(`${system}|${prompt}`); return { result: `re ${prompt}`, isError: false } } }, () => start)
    expect(answered).toBe(2)
    expect(asked).toEqual(['sys|USER:\na', 'sys|USER:\nb'])
    expect(Object.keys(files).sort()).toEqual([`relay/out/${start - 5000}_a.json`, `relay/out/${start - 1000}_b.json`])
    expect(files[`relay/out/${start - 1000}_b.json`]).toEqual({ id: 'b', result: 're USER:\nb', isError: false })
  })

  it('drops a request nobody is waiting on any more, one that is not a request, and answers left behind', async () => {
    const stale = ask('old', start - askWaitMs - 1000)
    const { store, files } = folder({ [stale[0]]: stale[1], 'relay/in/junk.json': { hello: 1 }, [`relay/in/${start}_x.json`]: { id: 'other', at: 'nonsense', system: 's', prompt: 'p' }, [`relay/out/${start - leftoverMs - 1}_gone.json`]: { id: 'gone', result: 'r', isError: false } })
    let called = 0
    expect(await answerAsks(store, { model: async () => { called += 1; return { result: '', isError: false } } }, () => start)).toBe(0)
    expect(called).toBe(0)
    expect(Object.keys(files)).toEqual([])
  })

  it('leaves a request waiting when the bridge has gone away', async () => {
    const one = ask('a', start - 1000)
    const { store, files } = folder({ [one[0]]: one[1] })
    expect(await answerAsks(store, { model: async () => { throw new BridgeUnreachableError() } }, () => start)).toBe(0)
    expect(Object.keys(files)).toEqual([one[0]])
  })
})

describe('who does personal background work', () => {
  const noBridge = { reached: () => false, ready: async () => false }
  const fresh = () => folder({ [pcFile]: { at: new Date().toISOString() } }).store

  it('goes by the work pc when a window there is answering, with or without a key', async () => {
    const keyed = { ...defaultSettings, aiMode: 'key' as const, anthropicApiKey: 'sk-made-up' }
    expect((await guessModel('personal', keyed, noBridge, fresh()))?.client).toBeInstanceOf(RelayModelClient)
    expect((await guessModel('personal', { ...keyed, anthropicApiKey: '' }, noBridge, fresh()))?.client).toBeInstanceOf(RelayModelClient)
  })

  it('goes by the key for an answer he is watching for, and by the pc for that only with no key', async () => {
    const keyed = { ...defaultSettings, aiMode: 'key' as const, anthropicApiKey: 'sk-made-up' }
    expect((await guessModel('personal', keyed, noBridge, fresh(), true))?.client).not.toBeInstanceOf(RelayModelClient)
    expect((await guessModel('personal', { ...keyed, anthropicApiKey: '' }, noBridge, fresh(), true))?.client).toBeInstanceOf(RelayModelClient)
  })

  it('goes by the key when the pc is not answering, and nowhere with neither', async () => {
    const keyed = { ...defaultSettings, aiMode: 'key' as const, anthropicApiKey: 'sk-made-up' }
    expect((await guessModel('personal', keyed, noBridge, folder().store))?.client).not.toBeInstanceOf(RelayModelClient)
    expect(await guessModel('personal', { ...keyed, anthropicApiKey: '' }, noBridge, folder().store)).toBeUndefined()
  })

  it('never carries work, and nothing with ai off', async () => {
    expect(await guessModel('work', defaultSettings, noBridge, fresh())).toBeUndefined()
    expect(await guessModel('personal', { ...defaultSettings, aiMode: 'off' }, noBridge, fresh())).toBeUndefined()
  })
})
