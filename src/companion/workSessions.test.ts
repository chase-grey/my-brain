import { describe, expect, it } from 'vitest'
import { deviceSigner, type SignedRelay } from './relaySigning'
import type { RelayFiles } from './phoneRelay'
import { askSessions, cleanSessions, deskSessions, groupSessions, keepSessions, keptSessions, readSessions, sessionLine, sessionsAgainMs, sessionsAskName, sessionsGiveUpMs, sessionsKeepMs, sessionsStep, type WorkSession } from './workSessions'

function memory() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

function drive(replies: Record<string, unknown> = {}) {
  const written: Record<string, unknown> = {}
  const files: RelayFiles = {
    readJson: async <T>(path: string) => replies[path] as T | undefined,
    writeJson: async (path, value) => { written[path] = value },
  }
  return { files, written }
}

function signer() {
  let kept: CryptoKeyPair | undefined
  return deviceSigner({ read: async () => kept, save: async (pair) => { kept = pair } })
}

const session = (id: string, extra: Partial<WorkSession> = {}): WorkSession => ({ id, name: id, folder: 'lab', state: 'done', at: '2026-12-11T15:00:00.000Z', asked: '', said: '', headline: '', ...extra })
const at = new Date('2026-12-11T15:00:00.000Z')
const ask = { id: 'sessions-a1', at: at.toISOString() }

describe('the sessions on the work pc', () => {
  it('asks from the phone with a signed message that says only that the list is wanted', async () => {
    const { files, written } = drive()
    const mine = signer()
    const left = await askSessions(files, mine, at, 'sessions-a1')
    expect(left).toEqual(ask)
    expect(Object.keys(written)).toEqual(['relay/in/20261211T150000000Z_sessions-a1.json'])
    const file = written['relay/in/20261211T150000000Z_sessions-a1.json'] as SignedRelay
    expect(Object.keys(file).sort()).toEqual(['body', 'key', 'sig', 'v'])
    expect(file.key).toBe((await mine.name()).id)
    expect(file.sig).not.toBe('')
    expect(JSON.parse(file.body)).toEqual({ ...ask, text: 'sessions', sessions: true })
  })

  it('names every ask so the pc can tell it from a chat message and clear it early', async () => {
    const { files, written } = drive()
    await askSessions(files, signer(), at)
    expect(Object.keys(written)[0]).toMatch(/^relay\/in\/20261211T150000000Z_sessions-[A-Za-z0-9_-]+\.json$/)
  })

  it('reads the answer left under the ask, and nothing until it has come', async () => {
    expect(await readSessions(drive().files, ask)).toBeUndefined()
    const { files } = drive({ [`relay/out/${sessionsAskName(ask)}`]: { id: ask.id, at: '2026-12-11T15:00:20.000Z', sessions: [session('lab 1', { state: 'asking' })] } })
    expect(await readSessions(files, ask)).toEqual({ list: { at: '2026-12-11T15:00:20.000Z', sessions: [session('lab 1', { state: 'asking' })] } })
  })

  it('says why when the pc could not list them, and when it has not let this phone in', async () => {
    const name = `relay/out/${sessionsAskName(ask)}`
    expect(await readSessions(drive({ [name]: { text: 'session runner is not running', isError: true } }).files, ask)).toEqual({ problem: 'session runner is not running' })
    expect(await readSessions(drive({ [name]: { text: 'this phone is not paired with the work pc', isError: true, unpaired: true } }).files, ask)).toMatchObject({ unpaired: true })
  })

  it('keeps only the words the screen shows from an answer, each cut to its length', () => {
    const cleaned = cleanSessions([
      { id: 'a', name: 'n'.repeat(200), folder: 'lab', state: 'running', at: '2026-12-11T15:00:00.000Z', asked: 5, said: 's'.repeat(9000), headline: 'tests failed', html: '<img src=x>' },
      { name: 'no id' },
      null,
      'words',
    ])
    expect(cleaned).toHaveLength(1)
    expect(cleaned[0]).toEqual({ id: 'a', name: 'n'.repeat(80), folder: 'lab', state: '', at: '2026-12-11T15:00:00.000Z', asked: '', said: 's'.repeat(4000), headline: 'tests failed' })
    expect(cleanSessions('not a list')).toEqual([])
  })

  it('puts the ones waiting on him first, then working, done and idle, each heard from last first', () => {
    const groups = groupSessions([
      session('old done', { at: '2026-12-11T10:00:00.000Z' }),
      session('new done', { at: '2026-12-11T14:00:00.000Z' }),
      session('busy', { state: 'working' }),
      session('stuck', { state: 'asking' }),
    ])
    expect(groups.map((group) => group.title)).toEqual(['needs you', 'working', 'done'])
    expect(groups[2].sessions.map((item) => item.id)).toEqual(['new done', 'old done'])
  })

  it('asks when there is no list or it is a minute old, looks while an ask waits, and stops after two minutes', () => {
    const now = at.getTime()
    expect(sessionsStep({}, now)).toBe('ask')
    expect(sessionsStep({ listAt: new Date(now - 1000).toISOString() }, now)).toBe('rest')
    expect(sessionsStep({ listAt: new Date(now - sessionsAgainMs).toISOString() }, now)).toBe('ask')
    expect(sessionsStep({ ask }, now + 5000)).toBe('look')
    expect(sessionsStep({ ask }, now + sessionsGiveUpMs + 1)).toBe('give-up')
  })

  it('never leaves another ask behind one the pc did not answer', () => {
    expect(sessionsStep({ gaveUp: true }, at.getTime())).toBe('rest')
    expect(sessionsStep({ gaveUp: true, listAt: '2026-12-01T00:00:00.000Z' }, at.getTime())).toBe('rest')
  })

  it('keeps one list on the device, written over, and lets it go after a week', () => {
    const store = memory()
    keepSessions({ at: at.toISOString(), sessions: [session('one')] }, store)
    keepSessions({ at: at.toISOString(), sessions: [session('two')] }, store)
    expect(keptSessions(store, at.getTime())?.sessions.map((item) => item.id)).toEqual(['two'])
    expect(keptSessions(store, at.getTime() + sessionsKeepMs + 1)).toBeUndefined()
    expect(keptSessions(memory(), at.getTime())).toBeUndefined()
  })

  it('asks the bridge at the desk, and says what it said when it could not', async () => {
    const answers = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
    expect((await deskSessions(answers(200, { at: at.toISOString(), sessions: [session('lab 1')] }))).sessions).toEqual([session('lab 1')])
    await expect(deskSessions(answers(503, { error: 'session runner is not running' }))).rejects.toThrow('session runner is not running')
  })

  it('names the folder under a session only when its name does not already say it', () => {
    const now = new Date('2026-12-11T18:00:00')
    const heard = new Date('2026-12-11T09:05:00').toISOString()
    expect(sessionLine(session('lab 3', { at: heard }), now)).not.toContain('lab ·')
    expect(sessionLine(session('fix the build', { at: heard }), now)).toMatch(/^lab · /)
  })
})
