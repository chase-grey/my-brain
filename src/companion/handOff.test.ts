import { describe, expect, it } from 'vitest'
import { createBridgeCompanion } from './companion'
import { buildWorkPrompt } from './companionPrompt'
import { loadHistory, saveConversation, type CompanionConversation } from './companionStore'
import { handOffAction, handOffOf, handOffPromptMax, takeHandOffs } from './handOff'
import { collectReplies, collectWith, postRelay, type RelayFiles, type RelayReply } from './phoneRelay'
import { deviceSigner, type SignedRelay } from './relaySigning'

function memory() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

const reply = [
  'Handing this to Claude Code on the pc.',
  '<hand-off title="request the new module">',
  'Submit an EMC2/Release helpdesk ticket asking for a new module.',
  'Say when it is in, with its number.',
  '</hand-off>',
].join('\n')

const summary = { today: '2026-12-11', openCount: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }

describe('a job the work chat hands to claude code on the work pc', () => {
  it('is taken out of the reply as its name and its task', () => {
    expect(takeHandOffs(reply)).toEqual({
      text: 'Handing this to Claude Code on the pc.',
      handOffs: [{ title: 'request the new module', prompt: 'Submit an EMC2/Release helpdesk ticket asking for a new module.\nSay when it is in, with its number.' }],
    })
  })

  it('is named by its first words when the chat gave it no name, and dropped when it has no task or is too long to send whole', () => {
    expect(takeHandOffs('<hand-off>file the ticket for the new module please</hand-off>').handOffs[0].title).toBe('file the ticket for the new module pleas')
    expect(takeHandOffs('ok <hand-off title="x">  </hand-off>')).toEqual({ text: 'ok', handOffs: [] })
    expect(takeHandOffs(`<hand-off title="x">${'p'.repeat(handOffPromptMax + 1)}</hand-off>`).handOffs).toEqual([])
  })

  it('waits on a card that shows the whole task, and the card alone is enough to approve it later', () => {
    const [handOff] = takeHandOffs(reply).handOffs
    const card = handOffAction(handOff, 'h1')
    expect(card).toMatchObject({ weight: 'heavy', status: 'pending', title: 'hand "request the new module" to claude code on the work pc' })
    expect(card.fields?.map((field) => field.value).join('\n')).toContain('Say when it is in, with its number.')
    expect(handOffOf(JSON.parse(JSON.stringify(card)))).toEqual(handOff)
    expect(handOffOf({ tool: 'block_time', fields: card.fields })).toBeUndefined()
  })

  it('keeps its card waiting when the app is closed and opened, where any other card ends', () => {
    const store = memory()
    const [handOff] = takeHandOffs(reply).handOffs
    const other = { ...handOffAction(handOff, 'b1'), tool: 'block_time' }
    saveConversation('work', { version: 1, id: 't1', turns: [{ role: 'assistant', text: '', at: '2026-12-11T18:00:00.000Z', actions: [handOffAction(handOff, 'h1'), other] }] }, store)
    expect(loadHistory('work', store)[0].turns[0].actions?.map((action) => action.status)).toEqual(['pending', 'expired'])
  })

  it('is a card on the phone, where the reply comes by work onedrive', async () => {
    const store = memory()
    const waiting = { id: 'a1', at: '2026-12-11T18:33:47.343Z' }
    const thread: CompanionConversation = { version: 1, id: 't1', turns: [{ role: 'user', text: 'submit a help desk ticket', at: waiting.at, relayId: waiting.id }], waiting: [waiting] }
    saveConversation('work', thread, store)
    const files: RelayFiles = { readJson: async <T>() => ({ id: 'a1', text: reply } as RelayReply as T), writeJson: async () => {} }
    await collectReplies(files, 'work', () => {}, Date.parse('2026-12-11T18:34:00.000Z'), store)
    const answer = loadHistory('work', store)[0].turns[1]
    expect(answer.text).toBe('Handing this to Claude Code on the pc.')
    expect(answer.actions).toHaveLength(1)
    expect(handOffOf(answer.actions![0])?.title).toBe('request the new module')
  })

  it('goes to the pc signed, with the task, once it is approved on the phone', async () => {
    const written: Record<string, unknown> = {}
    const files: RelayFiles = { readJson: async () => undefined, writeJson: async (path, value) => { written[path] = value } }
    let kept: CryptoKeyPair | undefined
    const signer = deviceSigner({ read: async () => kept, save: async (pair) => { kept = pair } })
    const [handOff] = takeHandOffs(reply).handOffs
    await postRelay(files, { id: 'h1', at: '2026-12-11T18:36:49.349Z', thread: 't1', text: handOff.title, handOff }, signer)
    const sent = written['relay/in/20261211T183649349Z_h1.json'] as SignedRelay
    expect(sent.sig).toBeTruthy()
    expect(JSON.parse(sent.body).handOff).toEqual(handOff)
  })

  it('brings what the session came to into the thread, at the desk as on the phone', async () => {
    const store = memory()
    const waiting = { id: 'h1', at: '2026-12-11T18:36:49.349Z' }
    saveConversation('work', { version: 1, id: 't1', turns: [{ role: 'assistant', text: 'Handing this over.', at: waiting.at }], waiting: [waiting] }, store)
    const asked: string[] = []
    const read = async (item: { id: string }) => { asked.push(item.id); return asked.length < 2 ? undefined : { text: 'Submitted. It is ticket 1.' } }
    await collectWith(read, 'work', () => {}, Date.parse('2026-12-11T18:40:00.000Z'), store)
    expect(loadHistory('work', store)[0].waiting).toEqual([waiting])
    await collectWith(read, 'work', () => {}, Date.parse('2026-12-11T18:41:00.000Z'), store)
    const thread = loadHistory('work', store)[0]
    expect(thread.waiting).toBeUndefined()
    expect(thread.turns[thread.turns.length - 1]).toMatchObject({ role: 'assistant', text: 'Submitted. It is ticket 1.' })
  })

  it('is a card at the desk too, beside any block of time, and with no calendar at all', async () => {
    const client = { chat: async () => ({ text: reply, sessionId: 's1', isError: false }), upload: async () => '' }
    const plain = await createBridgeCompanion({ client: client as never, sessionId: () => undefined, systemPrompt: () => '' }).send('submit a help desk ticket')
    expect(plain.text).toBe('Handing this to Claude Code on the pc.')
    expect(plain.actions.map((action) => handOffOf(action)?.title)).toEqual(['request the new module'])
    // It hangs on no model turn: the chat's screen answers it from the card.
    expect(plain.pending).toBeUndefined()
  })

  it('is what the work chat is told to do, in the rules that stay the same from one thread to the next', () => {
    const { rules } = buildWorkPrompt({ summary: summary as never })
    expect(rules).toContain('<hand-off title="')
    expect(rules).toContain('Hand over on the first ask.')
    expect(rules).toContain('do not tell them to open a terminal')
    expect(buildWorkPrompt({ summary: { ...summary, today: '2026-12-12' } as never }).rules).toBe(rules)
  })
})
