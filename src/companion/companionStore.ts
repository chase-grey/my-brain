import type { Domain } from '../domain/types'
import { newId } from '../format'
import type { CompanionAction } from './actions'
import type { AttachedMail } from './mailTools'
import { withoutData, type Attachment } from './attachments'
import { handOffTool } from './handOff'

/**
 * `relayId` marks a message the phone left for the work pc to answer (phoneRelay.ts). `retry` marks a failure that came
 * before anything was done: the message above it can be sent again as it was.
 */
export type CompanionTurn = { role: 'user' | 'assistant'; text: string; at: string; error?: boolean; retry?: boolean; actions?: CompanionAction[]; attachments?: Attachment[]; relayId?: string }

/** How long after a failure the message is sent again on its own when the connection comes back. After that it waits to be asked. */
export const resendWithinMs = 10 * 60_000

/** The message that can be sent again: the last one, when it failed before anything was done and all of it is still here. */
export function resendable(turns: CompanionTurn[]): CompanionTurn | undefined {
  const failed = turns[turns.length - 1]
  const asked = turns[turns.length - 2]
  if (!failed?.error || !failed.retry || asked?.role !== 'user' || asked.relayId) return undefined
  // A photo or pdf from a stored thread is kept by name only, so the message is no longer whole.
  if (asked.attachments?.some((item) => item.data === undefined)) return undefined
  return asked
}

/** Whether that message goes again by itself now that there is a connection: only while the failure is fresh. */
export function resendsItself(turns: CompanionTurn[], now: number): boolean {
  const failed = turns[turns.length - 1]
  return Boolean(resendable(turns)) && now - new Date(failed.at).getTime() < resendWithinMs
}
/** A message left for the work pc that has no answer yet. */
export type Waiting = { id: string; at: string }
export type CompanionConversation = { version: 1; id: string; turns: CompanionTurn[]; sessionId?: string; mail?: AttachedMail; waiting?: Waiting[] }
type History = { version: 1; conversations: CompanionConversation[] }

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const historyStorageKey = (domain: Domain) => `my-brain.${domain}.companion.history.v1`
// The single-thread key the chat used before it kept a history; read once and folded in.
const legacyStorageKey = (domain: Domain) => `my-brain.${domain}.companion.v1`
export const maxStoredTurns = 40
export const maxStoredConversations = 50

export const newConversation = (): CompanionConversation => ({ version: 1, id: newId('chat'), turns: [] })

// A photo or pdf is far too big for storage, so a stored turn keeps what was attached by name only.
function storedTurn(turn: CompanionTurn): CompanionTurn {
  if (!Array.isArray(turn.attachments)) return turn
  const attachments = turn.attachments.filter((item) => item && typeof item.name === 'string').map(withoutData)
  const { attachments: _dropped, ...rest } = turn
  return attachments.length ? { ...rest, attachments } : rest
}

// A card still waiting when the page closed cannot be resumed: the model's half of the turn lived only in memory.
// A hand-off is the exception: everything approving it needs is on the card, and its reply may arrive with the app closed.
function settleAction(action: CompanionAction): CompanionAction {
  if (action.tool === handOffTool && action.status === 'pending') return action
  return action.status === 'pending' || action.status === 'running' ? { ...action, status: 'expired' } : action
}

function storage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

function parseMail(raw: unknown): AttachedMail | undefined {
  const mail = raw as Partial<AttachedMail> | null | undefined
  if (!mail || typeof mail.id !== 'string' || typeof mail.text !== 'string') return undefined
  return { id: mail.id, subject: typeof mail.subject === 'string' ? mail.subject : '', from: typeof mail.from === 'string' ? mail.from : '', text: mail.text }
}

function parseConversation(raw: unknown): CompanionConversation | undefined {
  const parsed = raw as Partial<CompanionConversation> | null
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.turns)) return undefined
  const turns = parsed.turns
    .filter((turn) => (turn.role === 'user' || turn.role === 'assistant') && typeof turn.text === 'string')
    .map((turn) => Array.isArray(turn.actions) ? { ...turn, actions: turn.actions.map(settleAction) } : turn)
    .map(storedTurn)
  if (!turns.length) return undefined
  const mail = parseMail(parsed.mail)
  const waiting = Array.isArray(parsed.waiting) ? parsed.waiting.filter((item) => item && typeof item.id === 'string' && typeof item.at === 'string').map((item) => ({ id: item.id, at: item.at })) : []
  return {
    version: 1,
    id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newId('chat'),
    turns,
    ...(typeof parsed.sessionId === 'string' ? { sessionId: parsed.sessionId } : {}),
    ...(mail ? { mail } : {}),
    ...(waiting.length ? { waiting } : {}),
  }
}

function readJson(store: StorageLike | undefined, key: string): unknown {
  try {
    const raw = store?.getItem(key)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

function writeHistory(domain: Domain, conversations: CompanionConversation[], store: StorageLike | undefined): void {
  try {
    const history: History = { version: 1, conversations: conversations.slice(0, maxStoredConversations) }
    store?.setItem(historyStorageKey(domain), JSON.stringify(history))
  } catch {
    // The thread still lives in memory when storage is unavailable.
  }
}

/** Every stored conversation for the space, most recent first. */
export function loadHistory(domain: Domain, store: StorageLike | undefined = storage()): CompanionConversation[] {
  const parsed = readJson(store, historyStorageKey(domain)) as Partial<History> | undefined
  const conversations = Array.isArray(parsed?.conversations)
    ? parsed.conversations.map(parseConversation).filter((item): item is CompanionConversation => Boolean(item))
    : []
  const legacy = parseConversation(readJson(store, legacyStorageKey(domain)))
  if (legacy) {
    conversations.unshift(legacy)
    writeHistory(domain, conversations, store)
    try {
      store?.removeItem(legacyStorageKey(domain))
    } catch {
      // Left behind; it is folded in again next time, under the same id.
    }
  }
  return conversations
}

/** Puts the conversation at the top of the history, replacing any earlier copy. An empty conversation is dropped instead. */
export function saveConversation(domain: Domain, conversation: CompanionConversation, store: StorageLike | undefined = storage()): void {
  const rest = loadHistory(domain, store).filter((item) => item.id !== conversation.id)
  if (!conversation.turns.length) {
    writeHistory(domain, rest, store)
    return
  }
  writeHistory(domain, [{ ...conversation, turns: conversation.turns.slice(-maxStoredTurns).map(storedTurn) }, ...rest], store)
}

export function deleteConversation(domain: Domain, id: string, store: StorageLike | undefined = storage()): void {
  writeHistory(domain, loadHistory(domain, store).filter((item) => item.id !== id), store)
}

export function clearHistory(domain: Domain, store: StorageLike | undefined = storage()): void {
  try {
    store?.removeItem(historyStorageKey(domain))
    store?.removeItem(legacyStorageKey(domain))
  } catch {
    // Nothing to clear.
  }
}

/** The first thing the user said, or the first thing they attached, for the history list. */
export function conversationTitle(conversation: CompanionConversation): string {
  const first = conversation.turns.find((turn) => turn.role === 'user' && turn.text.trim())
  const attached = conversation.turns.find((turn) => turn.role === 'user' && turn.attachments?.length)?.attachments?.[0].name
  return (first?.text.trim() ?? attached ?? 'untitled').replace(/\s+/g, ' ')
}

export function conversationUpdatedAt(conversation: CompanionConversation): string {
  return conversation.turns[conversation.turns.length - 1]?.at ?? ''
}
