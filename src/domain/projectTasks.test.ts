import { describe, expect, it } from 'vitest'
import { projectLeftMin, projectTasks } from './allTasks'
import { emptyProductState } from '../productState'
import type { Project, Task } from './types'

const today = '2026-11-25'
const build: Project = { id: 'p1', domain: 'personal', title: 'home build', status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'build' }
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, taskId: id, domain: 'personal', title: id, completed: false, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, metadataComplete: true, projectId: 'p1', ...extra })
const state = { ...emptyProductState, projects: [build], projectSteps: [{ id: 's1', projectId: 'p1', title: 'pick tile', estimateMin: 60 }] }

describe('a project\'s tasks', () => {
  it('reads them as the tasks screen does, soonest first and new to sort last', () => {
    const tasks = [
      task('fresh', { metadataComplete: false }), task('someday'), task('late', { dueDate: '2026-11-20' }), task('friday', { dueDate: '2026-11-27' }),
      task('elsewhere', { projectId: 'p2' }), task('finished', { completed: true }), task('stretch', { recurrence: 'daily' }),
    ]
    expect(projectTasks(tasks, 'p1', today, 'personal').map((item) => [item.task.id, item.group])).toEqual([
      ['late', 'overdue'], ['friday', 'week'], ['someday', 'undated'], ['fresh', 'sort'],
    ])
  })

  it('counts its steps and its open tasks in the time left', () => {
    const tasks = [task('order windows', { estimateMin: 45 }), task('finished', { completed: true, estimateMin: 90 }), task('elsewhere', { projectId: 'p2' })]
    expect(projectLeftMin(state, tasks, 'p1', today, 'personal')).toBe(105)
    expect(projectLeftMin(state, [], 'p1', today, 'personal')).toBe(60)
  })
})
