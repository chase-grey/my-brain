import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Task } from '../domain/types'
import { today } from '../format'
import { TaskPage } from './TaskPage'

const task: Task = { id: 'a', taskId: 'a', domain: 'personal', title: 'call the dentist', completed: false, estimateMin: 30, originalEstimateMin: 30, priority: 3, pinned: false, carries: 0, metadataComplete: false }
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

it('opens a new task with its details already showing, and no add details button', () => {
  for (const html of [fresh(), fresh('work'), page()]) {
    expect(html).not.toContain('add details')
    for (const label of ['>due<', '>hide until<', '>time<', '>priority<', '>notes<']) expect(html).toContain(label)
  }
  const personal = fresh()
  for (const label of ['>where<', '>store<']) expect(personal).toContain(label)
})

it('has no energy on a new task, an edited one or one to sort, and opens one saved with an energy (issue #36)', () => {
  const old = { ...task, metadataComplete: true, energy: 'deep' } as Task
  for (const html of [fresh(), fresh('work'), page(task), page({ ...task, metadataComplete: true }), page(old), fromMail()]) {
    expect(html).not.toContain('energy')
    for (const label of ['>light<', '>focused<']) expect(html).not.toContain(label)
  }
  expect(page(old)).toContain('value="call the dentist"')
  expect(page(old)).toContain('>save<')
})

const draft = { title: 'pay the property tax', notes: '$2,140.00\n\nfrom Linden County Treasurer: Property tax statement', dueDate: '2027-01-31', guess: { estimateMin: 15, priority: 2 as const, place: ['home' as const] } }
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

const mailNoteHtml = '<p>Your <b>second installment</b> is due.</p><ul><li>$2,140.00</li></ul><p><a href="https://pay.example/tax">pay online</a></p>'
const withMail = (props: { draft?: typeof draft & { mail: { id: string; text: string; html?: string } }; existingTask?: Task; mailAppUrl?: string }) =>
  renderToStaticMarkup(<TaskPage domain="personal" projects={[]} onAdd={() => {}} onUpdate={() => {}} onDelete={() => {}} onDone={() => {}} onNotMine={() => {}} onCancel={() => {}} {...props} />)

it('shows the email on a task made from one, formatted, with a link to the thread in my mail', () => {
  const html = withMail({ draft: { ...draft, mail: { id: 'AQMk/ab+c=', text: 'Your second installment is due.', html: mailNoteHtml } }, mailAppUrl: 'https://chase-grey.github.io/my-mail/' })
  expect(html).toContain('<b>second installment</b>')
  expect(html).toContain('<li>$2,140.00</li>')
  expect(html).toContain('href="https://pay.example/tax"')
  expect(html).toContain(`href="https://chase-grey.github.io/my-mail/#thread/${encodeURIComponent('AQMk/ab+c=')}"`)
  expect(html).toContain('>open in my mail<')
})

it('shows the email as plain text when it has no rich text, and keeps it on the task once made', () => {
  const plain = withMail({ draft: { ...draft, mail: { id: 'm1', text: 'Line one\nLine two' } }, mailAppUrl: 'https://mail.example/' })
  expect(plain).toContain('class="mail-note is-plain"')
  expect(plain).toContain('Line one\nLine two')
  const made = withMail({ existingTask: { ...task, metadataComplete: true, mail: { id: 'm1', text: 'Line one', html: mailNoteHtml } }, mailAppUrl: 'https://mail.example/' })
  expect(made).toContain('<b>second installment</b>')
  expect(made).toContain('href="https://mail.example/#thread/m1"')
})

it('never draws what a kept email carries beyond the plain tags', () => {
  const html = withMail({ existingTask: { ...task, metadataComplete: true, mail: { id: 'm1', text: 'x', html: '<p onclick="steal()">hi<script>steal()</script><img src="https://track.example/p.gif"><a href="javascript:steal()">tap</a></p>' } } })
  expect(html).toContain('<p>hi')
  expect(html).toContain('tap')
  expect(html).not.toMatch(/<script|steal|onclick|<img|track\.example|javascript:/)
  expect(html).not.toContain('open in my mail')
})

it('shows no email on a task that was not made from one', () => {
  expect(page({ ...task, metadataComplete: true })).not.toContain('mail-note')
  expect(fromMail()).not.toContain('open in my mail')
})

it('says why an email could not be read, over a form to fill by hand', () => {
  const html = fromMail('could not open that email')
  expect(html).toMatch(/role="alert"[^>]*>could not open that email</)
  expect(html).toContain('>add task<')
})

it('lets a new task repeat, and a repeating one be changed, but not one To Do holds', () => {
  expect(page()).toContain('repeats')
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
