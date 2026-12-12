import { expect, it } from 'vitest'
import { doneThisWeek, nextSliceWeek, sliceChanges, weekStartOf } from './doneThisWeek'
import { stepTaskId } from './projectSteps'
import type { Activity, Project, Task } from './types'

const today = '2026-12-10' // a thursday; the week began monday 2026-12-07
const at = (day: string, time = '15:00') => new Date(`${day}T${time}:00`).toISOString()
const ticked = (taskId: string, day: string, time?: string, extra: Partial<Activity> = {}): Activity => ({ id: `${taskId}-${day}-${time}`, domain: 'personal', kind: 'task-completed', taskId, occurredAt: at(day, time), ...extra })
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, domain: 'personal', title: id, completed: true, taskId: id, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, ...extra })
const project = (id: string, extra: Partial<Project> = {}): Project => ({ id, domain: 'personal', title: id, status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'personal', ...extra })

it('finds the monday of the week a day is in', () => {
  expect(weekStartOf('2026-12-10')).toBe('2026-12-07')
  expect(weekStartOf('2026-12-07')).toBe('2026-12-07')
  expect(weekStartOf('2026-12-13')).toBe('2026-12-07')
})

it('counts what was ticked off since monday, by the area its project serves, then project, to buy, routines and other', () => {
  const projects = [project('shed', { servesDomain: 'projects' }), project('run', { servesDomain: 'body' }), project('taxes')]
  const tasks = [
    task('paint shed', { projectId: 'shed' }),
    task('buy wood', { projectId: 'shed' }),
    task('long run', { projectId: 'run' }),
    task('file forms', { projectId: 'taxes' }),
    task('milk', { storeType: 'grocery' }),
    task('call bank'),
    task('last week', {}),
    task('reopened', { completed: false }),
    task('vitamins', { completed: false, recurrence: 'daily', doneDays: ['2026-12-05', '2026-12-07', '2026-12-09'] }),
  ]
  const activities = [
    ticked('paint shed', '2026-12-08'), ticked('buy wood', '2026-12-09'), ticked('long run', '2026-12-07', '07:00'),
    ticked('file forms', '2026-12-10'), ticked('milk', '2026-12-08'), ticked('call bank', '2026-12-10'),
    ticked('last week', '2026-12-06'), ticked('reopened', '2026-12-09'),
  ]
  const groups = doneThisWeek(tasks, activities, projects, [], today, 'personal')
  expect(groups.map((group) => [group.label, group.items.map((item) => item.title)])).toEqual([
    ['body', ['long run']],
    ['projects', ['buy wood', 'paint shed']],
    ['taxes', ['file forms']],
    ['to buy', ['milk']],
    ['routines', ['vitamins', 'vitamins']],
    ['other', ['call bank']],
  ])
})

it('counts a task once however often it was ticked, takes project steps from the project, and keeps to its space', () => {
  const projects = [project('shed', { servesDomain: 'projects' })]
  const steps = [{ id: 's1', projectId: 'shed', title: 'sand the door', estimateMin: 30, doneAt: at('2026-12-09') }]
  const tasks = [task('twice'), task('work thing', { domain: 'work' })]
  const activities = [
    ticked('twice', '2026-12-08'), ticked('twice', '2026-12-09'),
    ticked(stepTaskId('s1'), '2026-12-09', '15:00', { projectId: 'shed' }),
    ticked('work thing', '2026-12-09', '15:00', { domain: 'work' }),
  ]
  const groups = doneThisWeek(tasks, activities, projects, steps, today, 'personal')
  expect(groups).toEqual([
    { label: 'projects', items: [{ id: stepTaskId('s1'), title: 'sand the door', at: at('2026-12-09') }] },
    { label: 'other', items: [{ id: 'twice', title: 'twice', at: at('2026-12-09') }] },
  ])
  expect(doneThisWeek(tasks, activities, projects, steps, today, 'work').map((group) => group.items.length)).toEqual([1])
})

it('keeps the last reading before monday as where each slice began the week', () => {
  const first = nextSliceWeek(undefined, '2026-12-03', { body: 50, mind: 40 })
  expect(first).toEqual({ weekStart: '2026-11-30', start: { body: 50, mind: 40 }, last: { body: 50, mind: 40 } })
  const later = nextSliceWeek(first, '2026-12-05', { body: 60, mind: 40 })
  expect(later.start).toEqual({ body: 50, mind: 40 })
  expect(later.last).toEqual({ body: 60, mind: 40 })
  // A new week begins from the last reading of the one before.
  const monday = nextSliceWeek(later, '2026-12-08', { body: 70, mind: 35, rest: 80 })
  expect(monday).toEqual({ weekStart: '2026-12-07', start: { body: 60, mind: 40 }, last: { body: 70, mind: 35, rest: 80 } })
  // Nothing changed: the same record, so nothing is saved again.
  const settled = nextSliceWeek(monday, '2026-12-09', { body: 70, mind: 35, rest: 80 })
  const again = nextSliceWeek(settled, '2026-12-09', { body: 70, mind: 35, rest: 80 })
  expect(again).toBe(settled)
  // A slice with no reading at the start of the week starts from its first one.
  expect(sliceChanges(settled, { body: 70, mind: 35, rest: 80 }, ['purpose', 'body', 'mind', 'rest'])).toEqual([
    { slice: 'body', from: 60, to: 70 },
    { slice: 'mind', from: 40, to: 35 },
    { slice: 'rest', from: 80, to: 80 },
  ])
})
