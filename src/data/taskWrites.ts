import type { ProviderTask, Task } from '../domain/types'
import type { ProviderTaskChanges, TaskProvider } from './taskProvider'

/**
 * What the personal tasks still owe Microsoft To Do. A task made, ticked, renamed, moved to another day or deleted
 * is written here first and sent after, so one made with no connection is not thrown away by the next sync and a tick
 * is not taken back. Until a write has gone up, a sync reads To Do as it will be once it has.
 */

const writesKey = 'my-brain.personal.taskWrites.v1'
/** A change To Do keeps refusing is given up on after this many tries. A failed connection is not a try. */
export const maxTries = 5
/** A change to a task that has waited this long is dropped. A task To Do has never had waits until it is sent or deleted here. */
export const writeKeptDays = 30

/** `create` is a task To Do has never had; it is sent as the task stands when it goes. `listId` is the list a change is made in. */
export type TaskWrite = { create?: true; listId?: string; changes: ProviderTaskChanges; at: string; tries?: number }
/** Task id to what it owes. */
export type TaskWrites = Record<string, TaskWrite>

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function storage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

export function loadTaskWrites(now = new Date().toISOString(), store: StorageLike | undefined = storage()): TaskWrites {
  try {
    const kept = JSON.parse(store?.getItem(writesKey) ?? '{}') as TaskWrites
    const oldest = new Date(new Date(now).getTime() - writeKeptDays * 86_400_000).toISOString()
    return Object.fromEntries(Object.entries(kept).filter(([, write]) => write.create || write.at >= oldest))
  } catch {
    return {}
  }
}

export function saveTaskWrites(writes: TaskWrites, store: StorageLike | undefined = storage()): void {
  try {
    store?.setItem(writesKey, JSON.stringify(writes))
  } catch {
    // Without storage the write is still tried now; it only cannot wait.
  }
}

export function withCreate(writes: TaskWrites, id: string, at: string): TaskWrites {
  return { ...writes, [id]: { create: true, changes: {}, at } }
}

/** A change to a task To Do has. One still waiting to be made needs none: it is sent as it stands. */
export function withChange(writes: TaskWrites, task: Pick<ProviderTask, 'id' | 'providerListId'>, changes: ProviderTaskChanges, at: string): TaskWrites {
  const waiting = writes[task.id]
  if (waiting?.create) return writes
  if (!task.providerListId) return writes
  return { ...writes, [task.id]: { listId: task.providerListId, changes: { ...waiting?.changes, ...changes }, at } }
}

/** A task deleted here. One To Do never had owes it nothing; one it has is closed there, which keeps it from coming back. */
export function withDelete(writes: TaskWrites, task: Pick<ProviderTask, 'id' | 'providerListId' | 'completed'>, at: string): TaskWrites {
  if (writes[task.id]?.create) return without(writes, task.id)
  return task.completed ? writes : withChange(writes, task, { completed: true }, at)
}

export function without(writes: TaskWrites, id: string): TaskWrites {
  const { [id]: _gone, ...rest } = writes
  return rest
}

/** To Do's tasks as they will read once every waiting change has gone up. */
export function withWaitingChanges<T extends ProviderTask>(providerTasks: T[], writes: TaskWrites): T[] {
  return providerTasks.map((task) => {
    const waiting = writes[task.id]
    return waiting && !waiting.create ? { ...task, ...waiting.changes } : task
  })
}

/** The ids of the tasks here that To Do has not been given yet. */
export function waitingCreates(writes: TaskWrites): Set<string> {
  return new Set(Object.entries(writes).filter(([, write]) => write.create).map(([id]) => id))
}

/** Whether a failure is the connection's, and so worth nothing to count: the same write is tried again as it is. */
export function connectionFailed(error: unknown): boolean {
  const status = (error as { status?: unknown } | undefined)?.status
  // Signed out, turned away for coming too fast, or the service is down: nothing is wrong with the write. An error
  // with no answer behind it (a sign-in that could not be renewed) never reached To Do at all.
  return typeof status === 'number' ? status === 401 || status === 429 || status >= 500 : true
}

function goneThere(error: unknown): boolean {
  const status = (error as { status?: unknown } | undefined)?.status
  return status === 404 || status === 410
}

export type SendDeps = {
  remote: Pick<TaskProvider, 'createTask' | 'updateTask'>
  listId: () => Promise<string>
  /** The task as it stands here, when it is still here. */
  task: (id: string) => Task | undefined
  /** To Do has made the task: it takes To Do's id here. */
  created: (localId: string, created: ProviderTask) => void
  load?: () => TaskWrites
  save?: (writes: TaskWrites) => void
  /** A write given up on, for the device log. */
  dropped?: (kind: 'create' | 'change', error: unknown) => void
}

/** The ids being sent right now, so two sends at once never make a task twice. */
const sending = new Set<string>()

/**
 * Sends what is waiting, oldest first. A write leaves the list when To Do has it, when the task is gone there, or when
 * To Do has refused it `maxTries` times. A failed connection ends the send with everything left as it was.
 * Resolves to how many are still waiting.
 */
export async function sendTaskWrites(deps: SendDeps): Promise<number> {
  const load = deps.load ?? (() => loadTaskWrites())
  const save = deps.save ?? saveTaskWrites
  const ids = Object.entries(load()).sort(([, a], [, b]) => a.at.localeCompare(b.at)).map(([id]) => id)
  for (const id of ids) {
    const write = load()[id]
    if (!write || sending.has(id)) continue
    sending.add(id)
    try {
      if (write.create) {
        const task = deps.task(id)
        if (!task) {
          save(without(load(), id))
          continue
        }
        const made = await deps.remote.createTask(await deps.listId(), task)
        // Made under To Do's id from here on, so a failure after this point never makes it a second time.
        const now = deps.task(id) ?? task
        const owed: ProviderTaskChanges = {
          ...(now.title !== made.title ? { title: now.title } : {}),
          ...(now.dueDate !== made.dueDate ? { dueDate: now.dueDate } : {}),
          ...(now.completed ? { completed: true } : {}),
        }
        const rest = without(load(), id)
        save(Object.keys(owed).length ? { ...rest, [made.id]: { listId: made.providerListId, changes: owed, at: write.at } } : rest)
        deps.created(id, made)
        if (Object.keys(owed).length) await sendChange(made.id, deps, load, save)
      } else {
        await sendChange(id, deps, load, save)
      }
    } catch (error) {
      if (connectionFailed(error)) return Object.keys(load()).length
      const tries = (write.tries ?? 0) + 1
      const still = load()[id]
      if (!write.create && (goneThere(error) || tries >= maxTries)) {
        deps.dropped?.('change', error)
        save(without(load(), id))
      } else if (still) {
        // A task To Do will not take stays here and is offered again at the next sync, rather than vanish.
        if (write.create && tries === maxTries) deps.dropped?.('create', error)
        save({ ...load(), [id]: { ...still, tries } })
      }
    } finally {
      sending.delete(id)
    }
  }
  return Object.keys(load()).length
}

async function sendChange(id: string, deps: SendDeps, load: () => TaskWrites, save: (writes: TaskWrites) => void): Promise<void> {
  const write = load()[id]
  if (!write || write.create || !write.listId) return
  const here = deps.task(id)
  const task: ProviderTask = { id, providerListId: write.listId, domain: 'personal', title: here?.title ?? '', completed: here?.completed ?? false }
  await deps.remote.updateTask(task, write.changes)
  // A change made while this one was on its way stays, and goes next.
  if (load()[id]?.at === write.at) save(without(load(), id))
}
