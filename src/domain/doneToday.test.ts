import { describe, expect, it } from 'vitest'
import { doneToday } from './doneToday'
import type { Activity, Task } from './types'

const today = '2026-11-25'
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, taskId: id, domain: 'personal', title: id, completed: false, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, ...extra })
const ticked = (taskId: string, time: string, day = today): Activity => ({ id: `${taskId}-${time}`, domain: 'personal', kind: 'task-completed', taskId, occurredAt: new Date(`${day}T${time}:00`).toISOString() })
const titles = (tasks: Task[], activities: Activity[], domain: 'personal' | 'work' = 'personal') => doneToday(tasks, activities, today, domain).map((item) => item.title)

describe('done today', () => {
  it('lists what was ticked off today, newest first', () => {
    const tasks = [task('bins', { completed: true }), task('dentist', { completed: true }), task('passport')]
    expect(titles(tasks, [ticked('bins', '09:10'), ticked('dentist', '14:30')])).toEqual(['dentist', 'bins'])
  })

  it('counts a late evening as today, by this clock and not the utc day', () => {
    expect(titles([task('late', { completed: true })], [ticked('late', '23:30')])).toEqual(['late'])
    expect(titles([task('early', { completed: true })], [ticked('early', '00:20')])).toEqual(['early'])
  })

  it('leaves out what was done on another day', () => {
    expect(titles([task('old', { completed: true })], [ticked('old', '10:00', '2026-11-24')])).toEqual([])
  })

  it('leaves out a task that was reopened', () => {
    expect(titles([task('again')], [ticked('again', '10:00')])).toEqual([])
  })

  it('lists a routine done today after the tasks, and not one done yesterday', () => {
    const tasks = [task('stretch', { recurrence: 'daily', lastCompletedDate: today }), task('vitamins', { recurrence: 'daily', lastCompletedDate: '2026-11-24' }), task('bins', { completed: true })]
    expect(titles(tasks, [ticked('bins', '09:10')])).toEqual(['bins', 'stretch'])
  })

  it('lists something bought under its store, as one task', () => {
    expect(titles([task('milk', { completed: true, storeType: 'grocery' })], [ticked('milk', '12:00')])).toEqual(['grocery shopping'])
  })

  it('gathers each store’s things bought today into one row, where the last of them was bought, newest thing first', () => {
    const tasks = [
      task('milk', { completed: true, storeType: 'grocery' }), task('eggs', { completed: true, storeType: 'grocery' }),
      task('cable', { completed: true, storeType: 'online' }), task('other junk', { completed: true, storeType: 'other' }),
      task('bins', { completed: true }), task('dentist', { completed: true }),
    ]
    const activities = [ticked('milk', '09:00'), ticked('bins', '10:00'), ticked('eggs', '11:00'), ticked('cable', '08:00'), ticked('dentist', '12:00'), ticked('other junk', '07:00')]
    const rows = doneToday(tasks, activities, today, 'personal')
    expect(rows.map((row) => row.title)).toEqual(['dentist', 'grocery shopping', 'bins', 'online shopping', 'shopping'])
    expect(rows[1].items?.map((item) => item.title)).toEqual(['eggs', 'milk'])
    expect(rows[1].estimateMin).toBe(60)
    expect(rows[0].items).toBeUndefined()
  })

  it('reads an old store name as the one it has now', () => {
    expect(titles([task('charger', { completed: true, storeType: 'amazon' as never })], [ticked('charger', '12:00')])).toEqual(['online shopping'])
  })

  it('puts a routine ticked today among the tasks by when it was ticked', () => {
    const tasks = [
      task('stretch', { recurrence: 'daily', lastCompletedDate: today, changedAt: new Date(`${today}T15:00:00`).toISOString() }),
      task('vitamins', { recurrence: 'daily', lastCompletedDate: today, changedAt: new Date(`${today}T08:00:00`).toISOString() }),
      task('bins', { completed: true }), task('dentist', { completed: true }),
    ]
    expect(titles(tasks, [ticked('bins', '09:10'), ticked('dentist', '16:00')])).toEqual(['dentist', 'stretch', 'bins', 'vitamins'])
  })

  it('keeps the most recently ticked at the top whatever order things came in', () => {
    const tasks = [task('a', { completed: true }), task('b', { completed: true }), task('c', { completed: true })]
    expect(titles(tasks, [ticked('b', '13:00'), ticked('c', '08:00'), ticked('a', '17:45')])).toEqual(['a', 'b', 'c'])
  })

  it('keeps the two spaces apart', () => {
    const tasks = [task('review', { completed: true, domain: 'work' }), task('bins', { completed: true })]
    const activities = [ticked('review', '10:00'), ticked('bins', '11:00')]
    expect(titles(tasks, activities, 'work')).toEqual(['review'])
    expect(titles(tasks, activities)).toEqual(['bins'])
  })
})
