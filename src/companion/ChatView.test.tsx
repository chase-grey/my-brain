import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AssistantRuntimeProvider, ComposerPrimitive, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react'
import { ReviewList, toReview } from './ActionParts'
import { AssistantMessage, ChatHead, HistoryList, MessageBox, UserMessage, composerButton, composerPlaceholder, toMessage } from './ChatView'
import type { CompanionTurn } from './companionStore'

function Thread({ turns }: { turns: CompanionTurn[] }) {
  const runtime = useExternalStoreRuntime({ messages: turns, convertMessage: toMessage, isRunning: false, onNew: async () => {}, onRespondToToolApproval: () => {} })
  return <AssistantRuntimeProvider runtime={runtime}>
    <ThreadPrimitive.Root><ThreadPrimitive.Viewport><ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} /></ThreadPrimitive.Viewport></ThreadPrimitive.Root>
  </AssistantRuntimeProvider>
}

const base = { id: 'a1', tool: 'delete_task', weight: 'heavy' as const, title: 'delete task "call plumber"', done: 'deleted task "call plumber"', fields: [{ label: 'task', value: 'call plumber' }] }

it('renders a waiting heavy action as a card with approve and dismiss', () => {
  const html = renderToStaticMarkup(<Thread turns={[{ role: 'assistant', text: 'removing it', at: '2026-11-04T10:00:00.000Z', actions: [{ ...base, status: 'pending' }] }]} />)
  expect(html).toContain('removing it')
  expect(html).toContain('class="action-card"')
  expect(html).toContain('delete task &quot;call plumber&quot;')
  expect(html).toContain('<dt>task</dt><dd>call plumber</dd>')
  expect(html).toContain('>approve</button>')
  expect(html).toContain('>dismiss</button>')
})

it('renders settled actions as receipt lines and skips the empty text part', () => {
  const html = renderToStaticMarkup(<Thread turns={[{ role: 'assistant', text: '', at: '2026-11-04T10:00:00.000Z', actions: [
    { ...base, id: 'a2', status: 'done' },
    { ...base, id: 'a3', weight: 'light', tool: 'create_task', title: 'add task "milk"', done: 'added task "milk"', status: 'undone' },
    { ...base, id: 'a4', status: 'dismissed' },
    { ...base, id: 'a5', status: 'failed', error: 'no task with that id' },
  ] }]} />)
  expect(html).not.toContain('class="md"')
  expect(html).toContain('action-receipt is-ok')
  expect(html).toContain('deleted task &quot;call plumber&quot;')
  expect(html).toContain('undone · added task &quot;milk&quot;')
  expect(html).toContain('dismissed · delete task &quot;call plumber&quot;')
  expect(html).toContain('couldn&#x27;t delete task &quot;call plumber&quot;')
  expect(html).toContain('no task with that id')
  expect(html).not.toContain('>undo</button>')
})

it('gathers every card still waiting, oldest first, and none that were answered', () => {
  const turns: CompanionTurn[] = [
    { role: 'assistant', text: '', at: '2026-11-04T10:00:00.000Z', actions: [{ ...base, id: 'w1', status: 'pending' }, { ...base, id: 'd1', status: 'done' }] },
    { role: 'user', text: 'and the other', at: '2026-11-04T10:01:00.000Z' },
    { role: 'assistant', text: '', at: '2026-11-04T10:01:05.000Z', actions: [{ ...base, id: 'x1', status: 'dismissed' }, { ...base, id: 'e1', status: 'expired' }, { ...base, id: 'w2', status: 'running' }] },
  ]
  expect(toReview(turns).map((action) => action.id)).toEqual(['w1', 'w2'])
  const html = renderToStaticMarkup(<ReviewList actions={toReview(turns)} respond={async () => {}} />)
  expect(html).toContain('aria-label="to review"')
  expect(html.match(/class="action-card"/g)).toHaveLength(2)
  expect(html.match(/>approve<\/button>/g)).toHaveLength(2)
  expect(html).toContain('<dt>task</dt><dd>call plumber</dd>')
})

it('lists past conversations by their first message with a delete button each', () => {
  const items = [
    { version: 1 as const, id: 'a', turns: [{ role: 'user' as const, text: '  what is on   today ', at: '2026-11-05T09:00:00.000Z' }, { role: 'assistant' as const, text: 'two meetings', at: '2026-11-05T09:00:05.000Z' }] },
    { version: 1 as const, id: 'b', turns: [{ role: 'user' as const, text: 'plan my week', at: '2026-11-01T09:00:00.000Z' }] },
  ]
  const html = renderToStaticMarkup(<HistoryList items={items} currentId="b" onOpen={() => {}} onDelete={() => {}} onDeleteAll={() => {}} />)
  expect(html).toContain('what is on today')
  expect(html).toContain('2 messages')
  expect(html).toContain('1 message<')
  expect(html).toContain('aria-label="delete plan my week"')
  expect(html).toContain('class="is-current"')
  expect(html).toContain('>delete all</button>')
  expect(renderToStaticMarkup(<HistoryList items={[]} onOpen={() => {}} onDelete={() => {}} onDeleteAll={() => {}} />)).toContain('no past conversations')
})

it('has no chat title at the top, only its controls, and no top row at all without them', () => {
  const html = renderToStaticMarkup(<ChatHead>{false}<button type="button">2 to review</button></ChatHead>)
  expect(html).toBe('<header class="view-head chat-head"><button type="button">2 to review</button></header>')
  expect(html).not.toContain('<h1')
  expect(renderToStaticMarkup(<ChatHead>{false}{undefined}</ChatHead>)).toBe('')
})

it('shows one button beside the message box: voice until there is something to send', () => {
  const idle = { voiceSupported: true, voiceOn: false, hasText: false, hasFiles: false }
  expect(composerButton(idle)).toBe('voice')
  expect(composerButton({ ...idle, hasText: true })).toBe('send')
  expect(composerButton({ ...idle, hasFiles: true })).toBe('send')
  // Spoken words land in the box while voice is on; the button stays the way out of voice.
  expect(composerButton({ ...idle, voiceOn: true, hasText: true })).toBe('voice')
  expect(composerButton({ ...idle, voiceSupported: false })).toBe('send')
})

it('leaves the message box to the browser to size, so it grows only when the words wrap', () => {
  function Box() {
    const runtime = useExternalStoreRuntime({ messages: [] as CompanionTurn[], convertMessage: toMessage, isRunning: false, onNew: async () => {} })
    return <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root><ComposerPrimitive.Root><MessageBox placeholder={composerPlaceholder({ checkingWork: false, openingMail: false, voice: 'idle' })} /></ComposerPrimitive.Root></ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  }
  const html = renderToStaticMarkup(<Box />)
  const box = html.match(/<textarea[^>]*>/)?.[0] ?? ''
  expect(box).toContain('class="composer-input"')
  expect(box).toContain('aria-label="message"')
  expect(box).toContain('rows="1"')
  // no height worked out from a hidden copy of the box
  expect(box).not.toContain('height')
  // blank at rest: no ghost text in the box
  expect(box).not.toContain('placeholder')
})

it('leaves the message box blank at rest and says only what is happening', () => {
  const rest = { checkingWork: false, openingMail: false, voice: 'idle' }
  expect(composerPlaceholder(rest)).toBeUndefined()
  expect(composerPlaceholder({ ...rest, voice: 'listening' })).toBe('listening')
  expect(composerPlaceholder({ ...rest, voice: 'recording' })).toBe('recording')
  expect(composerPlaceholder({ ...rest, openingMail: true })).toBe('opening email')
  expect(composerPlaceholder({ ...rest, checkingWork: true })).toBe('checking work pc')
})

it('never draws a picture from an address in a reply', () => {
  const html = renderToStaticMarkup(<Thread turns={[{ role: 'assistant', text: 'here it is ![chart](https://example.com/p.png?d=secret) and [a link](https://example.com/page)', at: '2026-11-04T10:00:00.000Z' }]} />)
  expect(html).toContain('here it is')
  expect(html).toContain('href="https://example.com/page"')
  expect(html).not.toContain('<img')
  expect(html).not.toContain('p.png')
})
