import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { QuickAdd } from './QuickAdd'

const html = (props: Partial<Parameters<typeof QuickAdd>[0]> = {}) => renderToStaticMarkup(<QuickAdd domain="personal" currentDay="2026-12-09" projects={[]} onAdd={() => {}} {...props} />)

it('draws the field and the chips, none lit when nothing is set', () => {
  const page = html()
  expect(page).toContain('placeholder="add a task"')
  for (const label of ['>due<', '>time<', '>priority<', 'aria-label="star"', '>remind me<']) expect(page).toContain(label)
  expect(page).not.toContain('class="selected"')
})

it('lights the due chip with today when added from today, and the project inside one', () => {
  expect(html({ defaults: { dueDate: '2026-12-09' } })).toContain('class="selected" aria-pressed="true" aria-expanded="false">today<')
  const inProject = html({ projects: [{ id: 'p1', title: 'Garage' }], defaults: { projectId: 'p1' } })
  expect(inProject).toContain('aria-pressed="true" aria-expanded="false">Garage<')
})

it('has no reminder and no project chip in work without projects', () => {
  const page = html({ domain: 'work' })
  expect(page).not.toContain('remind me')
  expect(page).not.toContain('>project<')
})
