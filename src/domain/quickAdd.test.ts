import { describe, expect, it } from 'vitest'
import { dueShortcuts, nextWeek, quickAddOn, quickDefaults, quickTask } from './quickAdd'

describe('quick add', () => {
  it('saves a task with no chips, at 30m, waiting under new to sort', () => {
    const task = quickTask({ title: '  call the dmv ', domain: 'personal', choice: {}, id: 't1' })
    expect(task).toMatchObject({ id: 't1', taskId: 't1', title: 'call the dmv', estimateMin: 30, originalEstimateMin: 30, priority: 3, pinned: false, completed: false, metadataComplete: false })
    expect(task?.dueDate).toBeUndefined()
  })

  it('takes nothing without words', () => {
    expect(quickTask({ title: '   ', domain: 'personal', choice: { dueDate: '2026-12-09' }, id: 't1' })).toBeUndefined()
  })

  it('a lit chip is his word on it, so the task is sorted with what was set', () => {
    const task = quickTask({ title: 'dmv', domain: 'personal', id: 't1', choice: { dueDate: '2026-12-11', estimateMin: 120, priority: 2, projectId: 'p1', starred: true, remindAt: '2026-12-11T09:00' } })
    expect(task).toMatchObject({ dueDate: '2026-12-11', estimateMin: 120, priority: 2, projectId: 'p1', pinned: true, remindAt: '2026-12-11T09:00', metadataComplete: true })
  })

  it('gives work no reminder and keeps it at the office', () => {
    const task = quickTask({ title: 'report', domain: 'work', id: 't1', choice: { remindAt: '2026-12-11T09:00' } })
    expect(task?.remindAt).toBeUndefined()
    expect(task?.place).toEqual(['office'])
  })

  it('offers today, tomorrow and next week, which starts on the coming monday', () => {
    expect(dueShortcuts('2026-12-09')).toEqual([
      { label: 'today', value: '2026-12-09' },
      { label: 'tomorrow', value: '2026-12-10' },
      { label: 'next week', value: '2026-12-14' },
    ])
    expect(nextWeek('2026-12-14')).toBe('2026-12-21')
    expect(nextWeek('2026-12-13')).toBe('2026-12-14')
    expect(dueShortcuts('2026-12-31')[1].value).toBe('2027-01-01')
  })

  it('is on tasks and never on today', () => {
    expect(quickAddOn('tasks')).toBe(true)
    for (const view of ['today', 'progress', 'chat', 'goals', 'task']) expect(quickAddOn(view)).toBe(false)
  })

  it('from a project the project, from tasks nothing', () => {
    expect(quickDefaults({ from: 'project', day: '2026-12-09', projectId: 'p1' })).toEqual({ projectId: 'p1' })
    expect(quickDefaults({ from: 'tasks', day: '2026-12-09' })).toEqual({})
  })
})
