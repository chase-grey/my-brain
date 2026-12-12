import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { task } from '../domain/fixtures'
import { withStoreOrder } from '../domain/shopping'
import type { Task } from '../domain/types'
import { StorePicker, StoresView, longPressAction } from './StoresView'

const item = (title: string, extra: Partial<Task> = {}) => task({ id: title, title, storeType: 'grocery', ...extra })
const html = (tasks: Task[], order = '') => renderToStaticMarkup(<StoresView activeStore="grocery" tasks={tasks} order={order} onStore={() => {}} onToggle={() => {}} onAdd={() => {}} onDelete={() => {}} onOrder={() => {}} />)

it('draws the grocery list in his order, with a search and a way to take each item off', () => {
  const page = html([item('milk'), item('apples'), item('eggs')], withStoreOrder('', 'grocery', ['egg', 'apple']))
  expect(page).toContain('placeholder="search"')
  expect(page.indexOf('>eggs<')).toBeLessThan(page.indexOf('>apples<'))
  expect(page.indexOf('>apples<')).toBeLessThan(page.indexOf('>milk<'))
  expect(page).toContain('aria-label="remove milk"')
  // Arranging is offered from the card's menu; the move buttons show only while arranging.
  expect(page).toContain('>arrange<')
  expect(page).not.toContain('move milk up')
})

it('draws an online item needed, ordered and arrived each its own way (issue #41)', () => {
  const online = (title: string, extra: Partial<Task> = {}) => item(title, { storeType: 'online', ...extra })
  const page = renderToStaticMarkup(<StoresView activeStore="online" tasks={[online('ink'), online('cable', { ordered: true }), online('paper', { completed: true })]}
    onStore={() => {}} onToggle={() => {}} onOrderState={() => {}} onAdd={() => {}} />)
  // A tap on a needed item orders it, and on an ordered one says it arrived.
  expect(page).toContain('aria-label="ordered ink"')
  expect(page).toContain('aria-label="arrived cable"')
  expect(page).toMatch(/class="toggle is-needed"[^>]*aria-pressed="false"/)
  expect(page).toMatch(/class="toggle is-ordered"[^>]*aria-pressed="mixed"/)
  expect(page).toContain('>ordered<')
  // Only an arrival is done: it leaves the online list, and the tab counts the two still coming.
  expect(page).not.toContain('>paper<')
  expect(page).toMatch(/online<small>2<\/small>/)
})

it('keeps the plain tick on the other stores', () => {
  const page = html([item('milk', { ordered: true })])
  expect(page).toContain('aria-label="bought milk"')
  expect(page).not.toContain('is-ordered')
})

it('opens the store picker on a long press on every list, online too (issue #74)', () => {
  expect(longPressAction(true, false)).toBe('pick')
  expect(longPressAction(true, true)).toBe('pick')
  // Without a way to change stores, online keeps its old long press and the rest have none.
  expect(longPressAction(false, true)).toBe('needed')
  expect(longPressAction(false, false)).toBeUndefined()
})

it('lists every store with a check on the ones the item is on (issue #74)', () => {
  const page = renderToStaticMarkup(<StorePicker item={item('Tape', { stores: ['grocery', 'hardware'] })} onToggleStore={() => {}} onClose={() => {}} />)
  expect(page).toContain('<h2>Tape</h2>')
  for (const store of ['grocery', 'online', 'hardware', 'thrift', 'marketplace', 'other']) expect(page).toContain(`<span>${store}</span>`)
  expect(page).toMatch(/aria-pressed="true" class="selected"[^>]*><span>grocery<\/span><svg/)
  expect(page).toMatch(/aria-pressed="true" class="selected"[^>]*><span>hardware<\/span><svg/)
  expect(page).toMatch(/aria-pressed="false" class=""[^>]*><span>online<\/span><\/button>/)
  expect(page).not.toContain('disabled')
  expect(page).not.toContain('need again')
  // The one list an item is on cannot be taken away here; an ordered online item can be needed again.
  const single = renderToStaticMarkup(<StorePicker item={item('ink', { storeType: 'online' })} onToggleStore={() => {}} onNeedAgain={() => {}} onClose={() => {}} />)
  expect(single).toMatch(/aria-pressed="true" class="selected" disabled=""><span>online<\/span>/)
  expect(single).toContain('>need again<')
})

it('keeps its plain words for an empty list, with nothing to search', () => {
  const page = html([])
  expect(page).toContain('nothing on the list')
  expect(page).not.toContain('placeholder="search"')
})
