import { describe, expect, it } from 'vitest'
import type { Task } from '../domain/types'
import type { WorkProviderTask } from './workBridgeProvider'
import { mergeWorkTasks } from './workTaskSync'

const remote: WorkProviderTask = {
  id: 'entry-1', providerListId: 'work', domain: 'work', title: 'PQA DLG 2332576', dueDate: '2026-09-08',
  completed: false, important: true, notes: 'ask Jev first',
}

const routine: Task = {
  id: 'work-email-zero', taskId: 'work-email-zero', domain: 'work', title: 'clear email', completed: false,
  estimateMin: 30, originalEstimateMin: 30, priority: 2, energy: 'shallow', recurrence: 'weekdays-135', pinned: false, carries: 0, metadataComplete: true,
}

describe('work task sync', () => {
  it('lands new tasks in triage with their notes and importance', () => {
    const [task] = mergeWorkTasks([remote], [])
    expect(task).toMatchObject({ id: 'entry-1', providerListId: 'work', title: 'PQA DLG 2332576', dueDate: '2026-09-08', notes: 'ask Jev first', priority: 1, metadataComplete: false })
  })

  it('keeps local triage while the bridge refreshes title, due date, and completion', () => {
    const triaged: Task = { ...remote, taskId: remote.id, estimateMin: 90, originalEstimateMin: 90, priority: 2, energy: 'deep', planDate: '2026-11-06', pinned: true, carries: 1, metadataComplete: true, notes: 'my own notes' }
    const [task] = mergeWorkTasks([{ ...remote, title: 'PQA DLG 2332576 (renamed)', dueDate: undefined, completed: true }], [triaged])
    expect(task).toMatchObject({ title: 'PQA DLG 2332576 (renamed)', dueDate: undefined, completed: true, estimateMin: 90, energy: 'deep', planDate: '2026-11-06', pinned: true, notes: 'my own notes', metadataComplete: true })
  })

  it('takes a task the bridge already sorted as sorted, once', () => {
    const sorted = { estimateMin: 90, priority: 2 as const, energy: 'deep' as const, hiddenUntil: '2026-12-24', pinned: true }
    const [task] = mergeWorkTasks([{ ...remote, important: false, sorted }], [])
    expect(task).toMatchObject({ estimateMin: 90, originalEstimateMin: 90, priority: 2, energy: 'deep', hiddenUntil: '2026-12-24', pinned: true, metadataComplete: true })
    const mine: Task = { ...task, estimateMin: 15, priority: 4, hiddenUntil: undefined }
    expect(mergeWorkTasks([{ ...remote, sorted }], [mine])[0]).toMatchObject({ estimateMin: 15, priority: 4, hiddenUntil: undefined })
  })

  it('sorts a task still under new to sort when the bridge has a sort for it', () => {
    const sorted = { estimateMin: 90, priority: 2 as const, energy: 'deep' as const, pinned: false }
    const [unsorted] = mergeWorkTasks([remote], [])
    expect(mergeWorkTasks([{ ...remote, sorted }], [unsorted])[0]).toMatchObject({ estimateMin: 90, priority: 2, energy: 'deep', metadataComplete: true })
  })

  it('drops a task that came from to do once the bridge no longer lists it', () => {
    const fromToDo: Task = { ...remote, id: 'outlook-entry', taskId: 'outlook-entry', providerListId: 'outlook', estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0 }
    expect(mergeWorkTasks([remote], [fromToDo]).map((task) => task.id)).toEqual(['entry-1'])
  })

  it('keeps routines and app-native tasks and drops tasks that left the window', () => {
    const gone: Task = { ...remote, id: 'entry-old', taskId: 'entry-old', estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0 }
    const typedOffline: Task = { ...routine, id: 'local-1', taskId: 'local-1', title: 'typed while the bridge was down', recurrence: undefined }
    expect(mergeWorkTasks([remote], [gone, routine, typedOffline]).map((task) => task.id)).toEqual(['entry-1', 'work-email-zero', 'local-1'])
  })
})
