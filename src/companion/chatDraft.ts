/**
 * What is typed in the chat's message box and not sent yet. The chat is drawn anew whenever its screen is left or it
 * moves in or out of the dock, which emptied the box. The words are kept here, one draft a space, in memory and on the
 * device, so they are still in the box on coming back, through a reload or the app being closed too. Sending empties
 * the box and so the draft; so does deleting the words by hand.
 */
type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Space = 'personal' | 'work'

export const chatDraftKey = (domain: Space) => `chat.draft.${domain}`

function deviceStore(): DraftStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

const drafts = new Map<Space, string>()

export function chatDraft(domain: Space, store: DraftStore | undefined = deviceStore()): string {
  const held = drafts.get(domain)
  if (held !== undefined) return held
  let kept = ''
  try {
    kept = store?.getItem(chatDraftKey(domain)) ?? ''
  } catch {
    // Storage refused: nothing kept.
  }
  drafts.set(domain, kept)
  return kept
}

export function keepChatDraft(domain: Space, text: string, store: DraftStore | undefined = deviceStore()): void {
  const draft = text.trim() ? text : ''
  drafts.set(domain, draft)
  try {
    if (draft) store?.setItem(chatDraftKey(domain), draft)
    else store?.removeItem(chatDraftKey(domain))
  } catch {
    // Storage refused: the draft still holds until the page reloads.
  }
}

/** For tests: as if the page had just loaded. */
export function forgetChatDraftsForReload(): void {
  drafts.clear()
}
