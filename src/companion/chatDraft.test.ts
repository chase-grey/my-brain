import { afterEach, describe, expect, it } from 'vitest'
import chat from './ChatView.tsx?raw'
import { chatDraft, chatDraftKey, forgetChatDraftsForReload, keepChatDraft } from './chatDraft'

function memoryStore() {
  const items = new Map<string, string>()
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) }
}

afterEach(() => forgetChatDraftsForReload())

describe('chat draft', () => {
  it('keeps an unsent draft when the chat is left and drawn again', () => {
    const store = memoryStore()
    keepChatDraft('personal', 'buy milk and', store)
    expect(chatDraft('personal', store)).toBe('buy milk and')
  })

  it('keeps it through a reload or the app being closed', () => {
    const store = memoryStore()
    keepChatDraft('personal', 'half a thought', store)
    forgetChatDraftsForReload()
    expect(chatDraft('personal', store)).toBe('half a thought')
  })

  it('empties once it is sent or deleted by hand', () => {
    const store = memoryStore()
    keepChatDraft('personal', 'something', store)
    keepChatDraft('personal', '', store)
    expect(chatDraft('personal', store)).toBe('')
    expect(store.items.has(chatDraftKey('personal'))).toBe(false)
    keepChatDraft('personal', 'again', store)
    keepChatDraft('personal', '   ', store)
    forgetChatDraftsForReload()
    expect(chatDraft('personal', store)).toBe('')
  })

  it('keeps one draft a space', () => {
    const store = memoryStore()
    keepChatDraft('work', 'work words', store)
    expect(chatDraft('personal', store)).toBe('')
    expect(chatDraft('work', store)).toBe('work words')
  })

  it('is put back in the chat\'s message box and kept as it changes', () => {
    expect(chat).toContain('const draft = chatDraft(domain)')
    expect(chat).toContain('if (composer.getState().text !== draft) composer.setText(draft)')
    expect(chat).toContain('return composer.subscribe(() => keepChatDraft(domain, composer.getState().text))')
  })

  it('still holds while the app is open when storage refuses', () => {
    const refusing = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } }
    keepChatDraft('personal', 'kept anyway', refusing)
    expect(chatDraft('personal', refusing)).toBe('kept anyway')
  })
})
