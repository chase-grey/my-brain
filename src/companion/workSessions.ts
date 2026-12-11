import { newId } from '../format'
import type { RelayFiles } from './phoneRelay'
import { sealed, type RelaySigner } from './relaySigning'

/**
 * The Claude Code sessions open on the work pc, to look in on from anywhere (AGENTS.md, "sessions").
 *
 * Read only: a session's name, its folder, whether it is working, asking or done, what was last asked of it and
 * what it last said. Nothing here types into a session, starts one or ends one.
 *
 * At the desk the list is asked of the bridge. Away from it the phone asks the way the work chat does: a signed
 * message in the app's folder on work OneDrive (`relay/in`), which the bridge answers with the list (`relay/out`).
 * Only a phone the pc has let in is answered, and the ask and its answer leave OneDrive after ten minutes. The
 * bridge's half is work/bridge/work-sessions.ps1.
 */
export type SessionState = 'asking' | 'working' | 'done' | ''
export type WorkSession = { id: string; name: string; folder: string; state: SessionState; at: string; asked: string; said: string; headline: string }
export type SessionList = { sessions: WorkSession[]; at: string }
export type SessionsAsk = { id: string; at: string }
/** What came of looking for an answer: the list, why there is none, or nothing yet. */
export type SessionsAnswer = { list: SessionList } | { problem: string; unpaired?: boolean } | undefined

/** While the screen is open the list is asked for again this long after it last came. */
export const sessionsAgainMs = 60_000
/** At the desk the bridge is right there, so it is asked more often. */
export const sessionsDeskMs = 15_000
/** How long an ask waits for the pc. After it the screen says so and asks again only when he does: an ask is a file, and a pc that is off would be left a pile of them. */
export const sessionsGiveUpMs = 2 * 60_000
/** How often the answer is looked for while an ask waits. */
export const sessionsLookMs = 2000
/** A kept list older than this is not shown: it says nothing about the pc as it is now. */
export const sessionsKeepMs = 7 * 24 * 60 * 60_000

const states: SessionState[] = ['asking', 'working', 'done', '']
const words = (value: unknown, max: number) => (typeof value === 'string' ? value : '').slice(0, max)

/** Only what the screen shows is kept from an answer, as plain words: work OneDrive is not proof of who wrote it. */
export function cleanSessions(raw: unknown): WorkSession[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 40).flatMap((item: Record<string, unknown> | null) => {
    const id = words(item?.id, 80)
    if (!item || !id) return []
    const state = states.includes(item.state as SessionState) ? item.state as SessionState : ''
    return [{ id, name: words(item.name, 80), folder: words(item.folder, 80), state, at: words(item.at, 40), asked: words(item.asked, 300), said: words(item.said, 4000), headline: words(item.headline, 200) }]
  })
}

export const sessionGroups: { state: SessionState; title: string }[] = [
  { state: 'asking', title: 'needs you' },
  { state: 'working', title: 'working' },
  { state: 'done', title: 'done' },
  { state: '', title: 'idle' },
]

/** The sessions by what they are doing, the ones waiting on him first, each group heard from last first. A group with nothing in it is left out. */
export function groupSessions(sessions: WorkSession[]): { state: SessionState; title: string; sessions: WorkSession[] }[] {
  return sessionGroups
    .map((group) => ({ ...group, sessions: sessions.filter((item) => item.state === group.state).sort((a, b) => b.at.localeCompare(a.at)) }))
    .filter((group) => group.sessions.length > 0)
}

/** Named by its time first, as a chat message is, and marked so the bridge knows which files to clear early. */
export function sessionsAskName(ask: SessionsAsk): string {
  return `${ask.at.replace(/[-:.]/g, '')}_${ask.id}.json`
}

/** Leaves the ask on work onedrive, signed by this phone. */
export async function askSessions(files: RelayFiles, signer: RelaySigner, now = new Date(), id = `sessions-${newId('ask')}`): Promise<SessionsAsk> {
  const ask = { id, at: now.toISOString() }
  await files.writeJson(`relay/in/${sessionsAskName(ask)}`, await sealed(signer, { ...ask, text: 'sessions', sessions: true }))
  return ask
}

type Reply = { sessions?: unknown; at?: unknown; text?: unknown; isError?: boolean; unpaired?: boolean }

function answerOf(reply: Reply | undefined, fallbackAt: string): SessionsAnswer {
  if (!reply) return undefined
  if (reply.unpaired) return { problem: 'this phone is not paired with the work pc', unpaired: true }
  if (reply.isError || !Array.isArray(reply.sessions)) return { problem: words(reply.text, 200) || 'the work pc could not list its sessions' }
  return { list: { sessions: cleanSessions(reply.sessions), at: words(reply.at, 40) || fallbackAt } }
}

/** The pc's answer to an ask, when it has come. */
export async function readSessions(files: RelayFiles, ask: SessionsAsk, now = new Date()): Promise<SessionsAnswer> {
  return answerOf(await files.readJson<Reply>(`relay/out/${sessionsAskName(ask)}`), now.toISOString())
}

/** The same list straight from the bridge, at the desk. */
export async function deskSessions(fetcher: typeof fetch = (input, init) => fetch(input, init), baseUrl = 'http://127.0.0.1:47321', now = new Date()): Promise<SessionList> {
  const response = await fetcher(`${baseUrl}/work/sessions`)
  const body = await response.json().catch(() => undefined) as (Reply & { error?: unknown }) | undefined
  if (!response.ok) throw new Error(words(body?.error, 200) || 'the work bridge could not list the sessions')
  const answer = answerOf(body, now.toISOString())
  if (!answer || !('list' in answer)) throw new Error(answer?.problem ?? 'the work bridge could not list the sessions')
  return answer.list
}

/** What the phone does next about its ask: leave one, look for the answer, or stop waiting. */
export function sessionsStep(state: { ask?: SessionsAsk; listAt?: string; gaveUp?: boolean }, now = Date.now()): 'ask' | 'look' | 'give-up' | 'rest' {
  if (state.ask) return now - Date.parse(state.ask.at) > sessionsGiveUpMs ? 'give-up' : 'look'
  if (state.gaveUp) return 'rest'
  return !state.listAt || now - Date.parse(state.listAt) >= sessionsAgainMs ? 'ask' : 'rest'
}

const KEPT_KEY = 'my-brain.work.sessions.v1'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The list as it last came, so the screen opens on something while the pc is asked again. One list, written over. */
export function keptSessions(store: Store = localStorage, now = Date.now()): SessionList | undefined {
  try {
    const kept = JSON.parse(store.getItem(KEPT_KEY) ?? 'null') as { sessions?: unknown; at?: unknown } | null
    const at = words(kept?.at, 40)
    if (!kept || !at || now - Date.parse(at) > sessionsKeepMs) return undefined
    return { sessions: cleanSessions(kept.sessions), at }
  } catch {
    return undefined
  }
}

export function keepSessions(list: SessionList, store: Store = localStorage): void {
  try {
    store.setItem(KEPT_KEY, JSON.stringify(list))
  } catch {
    // Asked for again at the next opening.
  }
}

/** When something happened, the way a person would say it: the time today, the day before that. */
export function sessionTime(at: string, now = new Date()): string {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return ''
  const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  if (when.toDateString() === now.toDateString()) return time
  return `${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toLowerCase()}, ${time}`
}

/** The line under a session's name: its folder when the name does not already say it, and when it was last heard from. */
export function sessionLine(session: WorkSession, now = new Date()): string {
  const folder = session.folder && !session.name.toLowerCase().includes(session.folder.toLowerCase()) ? session.folder : ''
  return [folder, sessionTime(session.at, now)].filter(Boolean).join(' · ')
}
