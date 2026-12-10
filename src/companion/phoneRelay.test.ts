import { describe, expect, it } from 'vitest'
import { loadHistory, saveConversation, type CompanionConversation } from './companionStore'
import { deviceSigner, type SignedRelay } from './relaySigning'
import { collectReplies, postRelay, relayGiveUpMs, relayLookMs, relayName, withPhoneChats, withReply, type RelayFiles, type RelayReply } from './phoneRelay'

function memory() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

function drive(replies: Record<string, RelayReply> = {}) {
  const written: Record<string, unknown> = {}
  const read: string[] = []
  const files: RelayFiles = {
    readJson: async <T>(path: string) => { read.push(path); return replies[path] as T | undefined },
    writeJson: async (path, value) => { written[path] = value },
  }
  return { files, written, read, replies }
}

function signer() {
  let kept: CryptoKeyPair | undefined
  return deviceSigner({ read: async () => kept, save: async (pair) => { kept = pair } })
}

const first = { id: 'a1', at: '2026-12-08T15:00:00.000Z' }
const second = { id: 'b2', at: '2026-12-08T15:01:00.000Z' }
const thread = (): CompanionConversation => ({
  version: 1,
  id: 't1',
  turns: [
    { role: 'user', text: 'what is due this week', at: first.at, relayId: first.id },
    { role: 'user', text: 'and who is out', at: second.at, relayId: second.id },
  ],
  waiting: [first, second],
})
const now = Date.parse('2026-12-08T15:05:00.000Z')

describe('the work chat away from the work pc', () => {
  it('leaves a message on work onedrive under its time, so the pc answers them in the order they were typed', async () => {
    const { files, written } = drive()
    await postRelay(files, { ...first, thread: 't1', text: 'what is due this week', context: 'the plan', model: 'sonnet', effort: 'medium' }, signer())
    expect(relayName(first) < relayName(second)).toBe(true)
    expect(Object.keys(written)).toEqual(['relay/in/20261208T150000000Z_a1.json'])
    const left = written['relay/in/20261208T150000000Z_a1.json'] as SignedRelay
    expect(JSON.parse(left.body)).toEqual({ ...first, thread: 't1', text: 'what is due this week', context: 'the plan', model: 'sonnet', effort: 'medium' })
  })

  it('never leaves a message unsigned, and never sends rules for the pc to start the chat with', async () => {
    const { files, written } = drive()
    const mine = signer()
    await postRelay(files, { ...first, thread: 't1', text: 'what is due this week' }, mine)
    const left = written['relay/in/20261208T150000000Z_a1.json'] as SignedRelay
    expect(Object.keys(left).sort()).toEqual(['body', 'key', 'sig', 'v'])
    expect(left.key).toBe((await mine.name()).id)
    expect(left.sig).not.toBe('')
    expect(left.body).not.toContain('systemPrompt')
  })

  it('says when the pc turned a message away because it has not let this phone in', async () => {
    const store = memory()
    saveConversation('work', thread(), store)
    const { files } = drive({ [`relay/out/${relayName(first)}`]: { text: 'this phone is not paired with the work pc', isError: true, unpaired: true } })
    expect(await collectReplies(files, 'work', () => {}, now, store)).toEqual({ unpaired: true })
    const answered = drive({ [`relay/out/${relayName(second)}`]: { text: 'two things' } })
    expect(await collectReplies(answered.files, 'work', () => {}, now, store)).toEqual({ unpaired: false })
  })

  it('reads and writes nowhere but the relay folder', async () => {
    const { files, written, read } = drive()
    const store = memory()
    saveConversation('work', thread(), store)
    await postRelay(files, { ...first, thread: 't1', text: 'x' }, signer())
    await collectReplies(files, 'work', undefined, now, store)
    expect([...Object.keys(written), ...read].every((path) => path.startsWith('relay/'))).toBe(true)
  })

  it('puts an answer under the message it answers, and keeps waiting on the rest', async () => {
    const { files } = drive({ [`relay/out/${relayName(first)}`]: { id: 'a1', text: 'two things' } })
    const store = memory()
    saveConversation('work', thread(), store)
    const seen: CompanionConversation[] = []
    await collectReplies(files, 'work', (changed) => seen.push(changed), now, store)
    const [saved] = loadHistory('work', store)
    expect(saved.turns.map((turn) => turn.text)).toEqual(['what is due this week', 'two things', 'and who is out'])
    expect(saved.waiting).toEqual([second])
    expect(seen).toHaveLength(1)
  })

  it('asks only after the oldest message of a thread, since they are answered in order', async () => {
    const { files, read } = drive({ [`relay/out/${relayName(second)}`]: { id: 'b2', text: 'early' } })
    const store = memory()
    saveConversation('work', thread(), store)
    await collectReplies(files, 'work', undefined, now, store)
    expect(read).toEqual([`relay/out/${relayName(first)}`])
    expect(loadHistory('work', store)[0].waiting).toEqual([first, second])
  })

  it('keeps what was typed while an answer was being fetched', async () => {
    const store = memory()
    saveConversation('work', { ...thread(), turns: thread().turns.slice(0, 1), waiting: [first] }, store)
    let asked = 0
    const files: RelayFiles = {
      readJson: async <T>(path: string) => {
        // The second message is sent while the first answer is on its way.
        if (!asked++) saveConversation('work', thread(), store)
        return (path.includes('_a1') ? { id: 'a1', text: 'two things' } : undefined) as T
      },
      writeJson: async () => {},
    }
    await collectReplies(files, 'work', undefined, now, store)
    const [saved] = loadHistory('work', store)
    expect(saved.turns.map((turn) => turn.text)).toEqual(['what is due this week', 'two things', 'and who is out'])
    expect(saved.waiting).toEqual([second])
  })

  it('shows an answer the pc could not give as a failure', async () => {
    const { files } = drive({ [`relay/out/${relayName(first)}`]: { id: 'a1', text: 'claude did not answer within 240 seconds', isError: true } })
    const store = memory()
    saveConversation('work', { ...thread(), turns: thread().turns.slice(0, 1), waiting: [first] }, store)
    await collectReplies(files, 'work', undefined, now, store)
    expect(loadHistory('work', store)[0].turns[1]).toMatchObject({ role: 'assistant', error: true })
  })

  it('stops waiting after a week with no answer, and says so', async () => {
    const { files } = drive()
    const store = memory()
    saveConversation('work', thread(), store)
    await collectReplies(files, 'work', undefined, Date.parse(first.at) + relayGiveUpMs - 1000, store)
    expect(loadHistory('work', store)[0].waiting).toHaveLength(2)
    await collectReplies(files, 'work', undefined, Date.parse(second.at) + relayGiveUpMs + 1000, store)
    const [saved] = loadHistory('work', store)
    expect(saved.waiting).toBeUndefined()
    expect(saved.turns.filter((turn) => turn.error).map((turn) => turn.text)).toEqual(['the work pc never answered', 'the work pc never answered'])
  })

  it('keeps what is waiting when the chat is closed and opened again', () => {
    const store = memory()
    saveConversation('work', thread(), store)
    const [saved] = loadHistory('work', store)
    expect(saved.waiting).toEqual([first, second])
    expect(saved.turns[0].relayId).toBe('a1')
  })

  it('an answer for a message no longer on the thread goes at the end', () => {
    const next = withReply({ ...thread(), turns: [] }, first, { role: 'assistant', text: 'late', at: first.at })
    expect(next.turns.map((turn) => turn.text)).toEqual(['late'])
    expect(next.waiting).toEqual([second])
  })
})

describe('looking for an answer', () => {
  const sent = Date.parse('2026-12-10T20:00:00.000Z')
  const waiting = (at: number) => ({ waiting: [{ id: 'relay-1', at: new Date(at).toISOString() }] })

  it('asks every two seconds after a message just sent', () => {
    expect(relayLookMs([waiting(sent)], sent + 30_000)).toBe(2000)
  })

  it('slows down once the pc has not answered for two minutes', () => {
    expect(relayLookMs([waiting(sent)], sent + 3 * 60_000)).toBe(8000)
  })

  it('goes by the newest message waiting, in any thread', () => {
    expect(relayLookMs([waiting(sent - 60 * 60_000), {}, waiting(sent)], sent + 30_000)).toBe(2000)
  })
})

describe('the phone\'s threads on the work pc', () => {
  const phone = { id: 'p1', sessionId: 'aaaaaaaa-0000-0000-0000-000000000001', turns: [{ role: 'user' as const, text: 'from the phone', at: '2026-12-08T15:00:00.000Z' }, { role: 'assistant' as const, text: 'answered', at: '2026-12-08T15:02:00.000Z' }] }
  const desk: CompanionConversation = { version: 1, id: 'd1', turns: [{ role: 'user', text: 'at the desk', at: '2026-12-08T14:00:00.000Z' }] }

  it('lists them with the ones typed here, newest first, as the claude session the bridge answered from', () => {
    const merged = withPhoneChats([desk], [phone])
    expect(merged.map((item) => item.id)).toEqual(['p1', 'd1'])
    expect(merged[0].sessionId).toBe(phone.sessionId)
  })

  it('shows the copy that was said in last', () => {
    const carriedOn: CompanionConversation = { version: 1, id: 'p1', sessionId: phone.sessionId, turns: [...phone.turns, { role: 'user', text: 'carried on at the desk', at: '2026-12-08T16:00:00.000Z' }] }
    expect(withPhoneChats([carriedOn], [phone])[0].turns).toHaveLength(3)
    const older: CompanionConversation = { ...carriedOn, turns: phone.turns.slice(0, 1) }
    expect(withPhoneChats([older], [phone])[0].turns).toHaveLength(2)
  })

  it('leaves out a thread with no session to carry on', () => {
    expect(withPhoneChats([], [{ ...phone, sessionId: '' }])).toEqual([])
  })
})
