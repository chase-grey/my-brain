import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ToolCallMessagePartProps } from '@assistant-ui/react'
import { ActionHandlersContext, ActionPart, memoryOf, type ActionHandlers } from '../companion/ActionParts'
import type { CompanionAction } from '../companion/actions'
import type { VaultStore } from '../companion/githubVault'
import { MemoriesView, MemoryForm, MemoryList } from './MemoriesView'

// Issue #79: a screen of every memory, opened from the … menu or from a memory named in the chat.
const memories = [
  { name: 'coffee-order', description: 'black, no milk', type: 'user' as const, content: 'No milk.' },
  { name: 'gym', description: 'mornings', type: 'project' as const, content: 'Mornings.' },
]
const vault = { listNotes: async () => [], readNote: async () => ({ content: '', sha: '' }), writeNote: async () => ({ sha: '' }), appendNote: async () => ({ sha: '' }), deleteNote: async () => {} } as VaultStore

it('lists every memory with what it is about and its type, each one opening', () => {
  const html = renderToStaticMarkup(<MemoryList memories={memories} onOpen={() => {}} onNew={() => {}} />)
  expect(html).toContain('<h1>memories</h1>')
  expect(html).toContain('aria-label="new memory"')
  expect(html).toContain('aria-label="open memory coffee-order"')
  expect(html).toContain('coffee order')
  expect(html).toContain('black, no milk')
  expect(html).toContain('project')
  expect(renderToStaticMarkup(<MemoryList memories={[]} onOpen={() => {}} onNew={() => {}} />)).toContain('no memories yet')
})

it('edits a memory by name, description, type and content, and offers delete', () => {
  const html = renderToStaticMarkup(<MemoryForm memory={memories[1]} onSave={async () => {}} onDelete={async () => {}} onBack={() => {}} />)
  expect(html).toContain('<h1>gym</h1>')
  for (const label of ['name', 'description', 'content']) expect(html).toContain(`<span>${label}</span>`)
  expect(html).toContain('value="gym"')
  expect(html).toContain('value="mornings"')
  expect(html).toContain('Mornings.</textarea>')
  expect(html).toMatch(/aria-pressed="true" class="selected">project</)
  for (const type of ['user', 'feedback', 'reference']) expect(html).toContain(`>${type}</button>`)
  expect(html).toContain('delete memory')
})

it('adds a new memory without a delete', () => {
  const html = renderToStaticMarkup(<MemoryForm onSave={async () => {}} onBack={() => {}} />)
  expect(html).toContain('<h1>new memory</h1>')
  expect(html).not.toContain('delete memory')
})

it('opens on the memory it was handed, and points at settings with no vault', () => {
  expect(renderToStaticMarkup(<MemoriesView vault={vault} folder="memory" start="coffee-order" onSettings={() => {}} />)).toContain('<h1>coffee order</h1>')
  expect(renderToStaticMarkup(<MemoriesView folder="memory" onSettings={() => {}} />)).toContain('add one in settings')
})

const action = (change: Partial<CompanionAction>): CompanionAction => ({ id: 'a1', tool: 'save_memory', weight: 'light', title: 'remember "coffee-order"', done: 'remembered "coffee-order"', status: 'done', ...change })

it('names the memory a receipt can open, only while it is there', () => {
  expect(memoryOf(action({}))).toBe('coffee-order')
  expect(memoryOf(action({ status: 'undone' }))).toBeUndefined()
  expect(memoryOf(action({ tool: 'forget_memory', title: 'forget memory "gym"', status: 'dismissed' }))).toBe('gym')
  expect(memoryOf(action({ tool: 'forget_memory', title: 'forget memory "gym"', status: 'done' }))).toBeUndefined()
  expect(memoryOf(action({ tool: 'create_task', title: 'add task "x"' }))).toBeUndefined()
})

it('makes a memory in the chat a button that opens it', () => {
  const opened: string[] = []
  const handlers: ActionHandlers = { canUndo: () => false, undo: async () => {}, openMemory: (name) => opened.push(name) }
  const render = (item: CompanionAction, value: ActionHandlers = handlers) => renderToStaticMarkup(<ActionHandlersContext.Provider value={value}><ActionPart {...({ artifact: item } as unknown as ToolCallMessagePartProps)} /></ActionHandlersContext.Provider>)
  expect(render(action({}))).toContain('aria-label="open memory coffee-order"')
  const pending = render(action({ tool: 'forget_memory', weight: 'heavy', title: 'forget memory "gym"', status: 'pending', fields: [{ label: 'memory', value: 'memory/gym.md' }] }))
  expect(pending).toContain('class="action-receipt-open"')
  expect(pending).toContain('memory/gym.md</button>')
  // Without a way to open it (the work chat), it stays words.
  expect(render(action({}), { canUndo: () => false, undo: async () => {} })).not.toContain('open memory')
})
