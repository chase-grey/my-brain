import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Task } from '../domain/types'
import { today } from '../format'
import { TaskPage } from './TaskPage'

const task: Task = { id: 'a', taskId: 'a', domain: 'personal', title: 'call the dentist', completed: false, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, metadataComplete: false }
const page = (existingTask?: Task) => renderToStaticMarkup(<TaskPage domain="personal" existingTask={existingTask} projects={[]} onAdd={() => {}} onUpdate={() => {}} onDelete={() => {}} onDone={() => {}} onNotMine={() => {}} onChat={() => {}} onCancel={() => {}} />)

it('offers mark done on a task still to be sorted, and on a sorted one', () => {
  expect(page(task)).toContain('>mark done<')
  expect(page({ ...task, metadataComplete: true })).toContain('>mark done<')
})

it('does not offer it on a task already done, or on a new one', () => {
  expect(page({ ...task, completed: true })).not.toContain('mark done')
  expect(page({ ...task, recurrence: 'daily', lastCompletedDate: today() } as Task)).not.toContain('mark done')
  expect(page()).not.toContain('mark done')
})

it('takes any length of time, typed, and shows the one the task has', () => {
  const html = page({ ...task, estimateMin: 200, metadataComplete: true })
  expect(html).toContain('value="3h 20m"')
  expect(html).not.toMatch(/<option[^>]*>45m</)
})

it('offers add to chat on a task that exists, not on a new one', () => {
  expect(page(task)).toContain('>add to chat<')
  expect(page()).not.toContain('add to chat')
})

const fresh = (domain: 'personal' | 'work' = 'personal') => renderToStaticMarkup(<TaskPage domain={domain} projects={[]} onAdd={() => {}} onUpdate={() => {}} onDelete={() => {}} onDone={() => {}} onNotMine={() => {}} onCancel={() => {}} onBuy={() => {}} onNote={() => {}} onJournal={() => {}} />)

it('opens the new page on a task, with to buy, a note and the journal one tap away', () => {
  const html = fresh()
  expect(html).toContain('<h1>new task</h1>')
  expect(html).toMatch(/aria-pressed="true"[^>]*>task</)
  for (const label of ['to buy', 'note', 'journal']) expect(html).toMatch(new RegExp(`aria-pressed="false"[^>]*>${label}<`))
})

it('gives work a task and a note, and nothing to buy', () => {
  const work = fresh('work')
  expect(work).toMatch(/aria-pressed="true"[^>]*>task</)
  expect(work).toMatch(/aria-pressed="false"[^>]*>note</)
  expect(work).not.toContain('>journal<')
  expect(work).not.toContain('>to buy<')
  expect(page(task)).not.toContain('>to buy<')
})

const draft = { title: 'pay the property tax', notes: '$2,140.00\n\nfrom Linden County Treasurer: Property tax statement', dueDate: '2027-01-31', guess: { estimateMin: 15, priority: 2 as const, energy: 'shallow' as const, place: ['home' as const] } }
const fromMail = (problem?: string) => renderToStaticMarkup(<TaskPage domain="personal" draft={problem ? undefined : draft} problem={problem} projects={[]} onAdd={() => {}} onUpdate={() => {}} onDelete={() => {}} onDone={() => {}} onNotMine={() => {}} onCancel={() => {}} onBuy={() => {}} onNote={() => {}} onJournal={() => {}} />)

it('opens a task from an email as a new task with every detail filled in and open', () => {
  const html = fromMail()
  expect(html).toContain('<h1>new task</h1>')
  expect(html).toContain('value="pay the property tax"')
  expect(html).toContain('value="2027-01-31"')
  expect(html).toContain('value="15m"')
  expect(html).toMatch(/<option value="2" selected="">high</)
  expect(html).toContain('from Linden County Treasurer: Property tax statement')
  expect(html).toContain('>add task<')
  expect(html).not.toContain('>add details<')
  expect(html).not.toContain('>to buy<')
})

it('says why an email could not be read, over a form to fill by hand', () => {
  const html = fromMail('could not open that email')
  expect(html).toMatch(/role="alert"[^>]*>could not open that email</)
  expect(html).toContain('>add task<')
})

it('lets a new task repeat, and a repeating one be changed, but not one To Do holds', () => {
  expect(page()).not.toContain('repeats')
  const routine = { ...task, metadataComplete: true, recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-09-03', timeWindow: 'morning' } as Task
  const html = page(routine)
  expect(html).toContain('repeats')
  expect(html).toMatch(/<option value="2" selected="">every other day/)
  expect(html).not.toContain('>no<')
  expect(html).toContain('>when<')
  expect(html).not.toContain('>due<')
  expect(html).not.toContain('>store<')
  expect(page({ ...task, metadataComplete: true })).not.toContain('repeats')
})

it('shows a repeating task its streak, and no other task one', () => {
  const day = (back: number) => new Date(Date.parse(`${today()}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10)
  const routine = { ...task, metadataComplete: true, recurrence: 'daily', repeatFrom: day(9), doneDays: [9, 8, 7, 6, 5, 4, 3, 1, 0].map(day) } as Task
  const html = page(routine)
  expect(html).toContain('<strong>9</strong> days')
  expect(html).toContain('is-frozen')
  expect(html).toContain('9 of 10 in the last 4 weeks')
  expect(page({ ...task, metadataComplete: true })).not.toContain('streak')
})
