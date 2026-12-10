import { describe, expect, it } from 'vitest'
import type { ProviderTask, Task } from '../domain/types'
import { mergePersonalTasks } from './personalTaskSync'
import { loadTaskWrites, maxTries, saveTaskWrites, sendTaskWrites, waitingCreates, withChange, withCreate, withDelete, withWaitingChanges, type TaskWrites } from './taskWrites'

const at = '2026-12-10T12:00:00.000Z'
const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'local-1', taskId: 'local-1', domain: 'personal', title: 'call the vet', completed: false,
  estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, metadataComplete: true, ...overrides,
})
const inToDo = (overrides: Partial<ProviderTask> = {}): ProviderTask => ({ id: 'todo-1', providerListId: 'list', domain: 'personal', title: 'call the vet', completed: false, ...overrides })

class GraphFailure extends Error {
  constructor(readonly status: number) { super(`microsoft graph returned ${status}`) }
}

function memory(start: TaskWrites = {}) {
  let writes = start
  return { load: () => writes, save: (next: TaskWrites) => { writes = next } }
}

describe('what the tasks owe to do', () => {
  it('keeps a task made with no connection through a sync, until to do has it', () => {
    const writes = withCreate({}, 'local-1', at)
    const kept = mergePersonalTasks([], [], [task()], at, waitingCreates(writes))
    expect(kept.map((item) => item.id)).toEqual(['local-1'])
    // Without the write it is what it was before: a task the sync never heard of.
    expect(mergePersonalTasks([], [], [task()], at)).toEqual([])
  })

  it('reads to do as it will be once a waiting tick, name or day has gone up', () => {
    let writes = withChange({}, inToDo(), { completed: true }, at)
    writes = withChange(writes, inToDo(), { title: 'call the vet today' }, at)
    expect(withWaitingChanges([inToDo()], writes)[0]).toMatchObject({ completed: true, title: 'call the vet today' })
  })

  it('owes nothing for a change to a task still waiting to be made, or for deleting it', () => {
    const writes = withCreate({}, 'local-1', at)
    expect(withChange(writes, { id: 'local-1' }, { completed: true }, at)).toBe(writes)
    expect(withDelete(writes, { id: 'local-1', completed: false }, at)).toEqual({})
  })

  it('closes a deleted task in to do, so it does not come back', () => {
    expect(withDelete({}, inToDo(), at)['todo-1'].changes).toEqual({ completed: true })
  })

  it('sends a waiting task as it stands now, and gives it the id to do made', async () => {
    const store = memory(withCreate({}, 'local-1', at))
    let here: Task[] = [task({ title: 'call the vet today', completed: true })]
    const calls: string[] = []
    const left = await sendTaskWrites({
      ...store,
      listId: async () => 'list',
      task: (id) => here.find((item) => item.id === id),
      created: (localId, made) => { here = here.map((item) => item.id === localId ? { ...item, id: made.id } : item) },
      remote: {
        createTask: async (_list, made) => { calls.push(`create ${made.title}`); return inToDo({ title: made.title }) },
        updateTask: async (made, changes) => { calls.push(`update ${made.id} ${JSON.stringify(changes)}`); return inToDo() },
      },
    })
    expect(calls).toEqual(['create call the vet today', 'update todo-1 {"completed":true}'])
    expect(here[0].id).toBe('todo-1')
    expect(left).toBe(0)
  })

  it('leaves everything waiting when the connection fails, and counts no try', async () => {
    const store = memory(withChange(withCreate({}, 'local-1', at), inToDo(), { completed: true }, '2026-12-10T12:01:00.000Z'))
    const left = await sendTaskWrites({
      ...store,
      listId: async () => 'list',
      task: () => task(),
      created: () => {},
      remote: { createTask: async () => { throw new TypeError('failed to fetch') }, updateTask: async () => inToDo() },
    })
    expect(left).toBe(2)
    expect(store.load()['local-1'].tries).toBeUndefined()
  })

  it('gives up on a change to do keeps refusing, and on one to a task that is gone there', async () => {
    const refused = memory(withChange({}, inToDo(), { title: 'x' }, at))
    const deps = { listId: async () => 'list', task: () => undefined, created: () => {} }
    for (let turn = 0; turn < maxTries; turn += 1) {
      await sendTaskWrites({ ...refused, ...deps, remote: { createTask: async () => inToDo(), updateTask: async () => { throw new GraphFailure(400) } } })
    }
    expect(refused.load()).toEqual({})

    const gone = memory(withChange({}, inToDo(), { completed: true }, at))
    await sendTaskWrites({ ...gone, ...deps, remote: { createTask: async () => inToDo(), updateTask: async () => { throw new GraphFailure(404) } } })
    expect(gone.load()).toEqual({})
  })

  it('never gives up on a task to do has not been given', async () => {
    const store = memory(withCreate({}, 'local-1', at))
    for (let turn = 0; turn < maxTries + 2; turn += 1) {
      await sendTaskWrites({ ...store, listId: async () => 'list', task: () => task(), created: () => {}, remote: { createTask: async () => { throw new GraphFailure(400) }, updateTask: async () => inToDo() } })
    }
    expect(waitingCreates(store.load()).has('local-1')).toBe(true)
  })

  it('keeps a change made while the last one was on its way', async () => {
    const store = memory(withChange({}, inToDo(), { completed: true }, at))
    await sendTaskWrites({
      ...store,
      listId: async () => 'list',
      task: () => undefined,
      created: () => {},
      remote: {
        createTask: async () => inToDo(),
        updateTask: async () => { store.save(withChange(store.load(), inToDo(), { completed: false }, '2026-12-10T12:05:00.000Z')); return inToDo() },
      },
    })
    expect(store.load()['todo-1'].changes.completed).toBe(false)
  })

  it('drops a change that has waited a month, and keeps a task that has', () => {
    const kept = new Map<string, string>()
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } }
    saveTaskWrites({ ...withCreate({}, 'local-1', '2026-10-01T00:00:00.000Z'), ...withChange({}, inToDo(), { completed: true }, '2026-10-01T00:00:00.000Z') }, store)
    expect(Object.keys(loadTaskWrites(at, store))).toEqual(['local-1'])
  })
})
