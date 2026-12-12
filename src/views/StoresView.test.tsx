import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { task } from '../domain/fixtures'
import { withStoreOrder } from '../domain/shopping'
import type { Task } from '../domain/types'
import { StoresView } from './StoresView'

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

it('keeps its plain words for an empty list, with nothing to search', () => {
  const page = html([])
  expect(page).toContain('nothing on the list')
  expect(page).not.toContain('placeholder="search"')
})
