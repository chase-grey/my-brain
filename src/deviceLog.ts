// What the app did on this device when something might need looking into later: steps, counts, error codes.
// A phone cannot be inspected from a computer, so the lines are kept here and a copy goes to the account's app
// folder (`logs/<device>.txt`), where they can be read from the pc. Settings shows the same lines (`device log`).
// It never holds what was said, typed or read: no words heard, no message, no title, no token, no email.
import { APP_COMMIT } from './appUpdate'
import { isNativeApp } from './native/platform'
import { scrub, words } from './signInLog'

const KEY = 'device.log'
const SENT_KEY = 'device.log.sent'
export const maxLines = 300
export const keepDays = 14
/** How long after a problem its lines are sent, so the steps that follow it go along. */
export const sendAfterMs = 5000

type Store = Pick<Storage, 'getItem' | 'setItem'>
type Writer = { writeText(path: string, contents: string): Promise<void> }

function store(): Store | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

const problemListeners = new Set<() => void>()

/** Called a moment after a problem is written down, once for a burst of them. */
export function onDeviceProblem(listener: () => void): () => void {
  problemListeners.add(listener)
  return () => { problemListeners.delete(listener) }
}

let problemTimer: ReturnType<typeof setTimeout> | undefined

function fresh(lines: string[], now: Date): string[] {
  const oldest = new Date(now.getTime() - keepDays * 86400000).toISOString()
  return lines.filter((line) => line.slice(0, 24) >= oldest).slice(-maxLines)
}

/**
 * Adds a line: where in the app, what happened, and any numbers or codes that go with it. A `problem` is sent to
 * the account soon after. Callers pass lengths and codes, never text a person wrote or said.
 */
export function noteDevice(area: string, step: string, detail?: unknown, problem = false, kept: Store | undefined = store(), now: Date = new Date()): void {
  if (!kept) return
  try {
    const lines = (kept.getItem(KEY) ?? '').split('\n').filter(Boolean)
    lines.push(scrub(`${now.toISOString()} ${area} ${problem ? '! ' : ''}${step} ${words(detail)}`.trim()).replace(/\s*\n\s*/g, ' '))
    kept.setItem(KEY, fresh(lines, now).join('\n'))
  } catch {
    return
  }
  if (!problem || !problemListeners.size) return
  clearTimeout(problemTimer)
  problemTimer = setTimeout(() => { for (const listener of problemListeners) listener() }, sendAfterMs)
}

export function deviceLog(kept: Store | undefined = store()): string {
  try {
    return kept?.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

/** The line a log starts with: which build, in what, on what. */
export function aboutThisDevice(): string {
  return `build ${APP_COMMIT} · ${isNativeApp() ? 'android app' : 'browser'} · ${navigator.userAgent}`
}

/** An error as the log keeps it. Anything it quotes is taken out: a parse error quotes the text it choked on. */
export function errorLine(error: unknown): string {
  const name = error && typeof error === 'object' && typeof (error as { name?: unknown }).name === 'string' ? (error as { name: string }).name : 'error'
  const message = error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string' ? (error as { message: string }).message : String(error)
  return `${name} · ${message.replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '…').slice(0, 160)}`
}

/** Writes down errors nothing caught, so a screen that broke on the phone says where. */
export function watchForErrors(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener('error', (event) => {
    const { filename, lineno, colno, error, message } = event as ErrorEvent
    noteDevice('app', 'uncaught', { error: errorLine(error ?? message), at: `${String(filename ?? '').split('/').pop()?.split('?')[0] ?? ''}:${lineno}:${colno}` }, true)
  })
  target.addEventListener('unhandledrejection', (event) => {
    noteDevice('app', 'unhandled', { error: errorLine((event as PromiseRejectionEvent).reason) }, true)
  })
}

/**
 * Puts this device's lines in the account, one file a device, written over each time. Nothing is sent when
 * nothing was added since the last time. A failed send costs nothing: the lines stay and go next time.
 */
export async function sendDeviceLog(writer: Writer, deviceId: string, about: string, kept: Store | undefined = store()): Promise<boolean> {
  const lines = deviceLog(kept)
  const last = lines.slice(lines.lastIndexOf('\n') + 1)
  if (!kept || !lines || kept.getItem(SENT_KEY) === last) return false
  await writer.writeText(`logs/${deviceId}.txt`, `${about}\n${lines}\n`)
  try {
    kept.setItem(SENT_KEY, last)
  } catch {
    // Sent again next time.
  }
  return true
}
