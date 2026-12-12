import type { Activity, Domain, StoreType, Task } from './types'
import { isDoneToday } from './personalNow'
import { currentStore, storeLabel } from './shopping'

/** The day on this device's clock that a moment fell on. */
export function localDay(moment: string): string {
  return new Date(moment).toLocaleDateString('en-CA')
}

/** A row on the done today card: a task, or a store's things bought today gathered as one (`items`). */
export type DoneItem = Task & { items?: Task[] }

/** The id of the one row a store's things bought today are gathered under. */
export function shoppingId(store: StoreType): string {
  return `shopping:${store}`
}

/** What that row is called: grocery shopping, online shopping, and plain shopping for other. */
export function shoppingTitle(store: StoreType): string {
  return store === 'other' ? 'shopping' : `${storeLabel(store).toLowerCase()} shopping`
}

/**
 * What was ticked off today, for the card at the bottom of today (AGENTS.md, "done today"): tasks, store items and
 * routines, newest first. A routine keeps a day, not a time, so it goes by when it was last changed here, which a tick
 * is; one with no time today goes after the rest. A task ticked off somewhere else leaves no record of when and is
 * not listed, and neither is one that was reopened. A project's steps ticked off today (`steps`) sit among the tasks,
 * by when each was ticked.
 *
 * Things bought are not a task each (issue #34): a store's things bought today are one row, `grocery shopping`,
 * sitting where the last of them was bought, with the things under it.
 */
export function doneToday(tasks: Task[], activities: Activity[], today: string, domain: Domain, steps: { task: Task; at: string }[] = []): DoneItem[] {
  const at = new Map<string, string>()
  for (const item of activities) {
    if (item.kind === 'task-completed' && item.taskId && localDay(item.occurredAt) === today) at.set(item.taskId, item.occurredAt)
  }
  const mine = tasks.filter((task) => task.domain === domain && task.kind !== 'delegated' && isDoneToday(task, today))
  for (const task of mine) {
    if (task.recurrence) at.set(task.id, task.changedAt && localDay(task.changedAt) === today ? task.changedAt : '')
  }
  for (const step of steps) at.set(step.task.id, step.at)
  const listed = [...mine.filter((task) => task.recurrence || at.has(task.id)), ...steps.map((step) => step.task)]

  const rows: { item: DoneItem; at: string }[] = []
  const stores = new Map<StoreType, { item: DoneItem; at: string }>()
  for (const task of listed) {
    const when = at.get(task.id) ?? ''
    const store = task.recurrence ? undefined : currentStore(task.storeType)
    if (!store) {
      rows.push({ item: task, at: when })
      continue
    }
    const group = stores.get(store)
    if (group) {
      group.item.items!.push(task)
      if (when > group.at) group.at = when
      continue
    }
    const made = { item: { ...task, id: shoppingId(store), taskId: shoppingId(store), title: shoppingTitle(store), items: [task] }, at: when }
    stores.set(store, made)
    rows.push(made)
  }
  for (const { item } of stores.values()) {
    item.items!.sort((a, b) => (at.get(b.id) ?? '').localeCompare(at.get(a.id) ?? ''))
    item.estimateMin = item.items!.reduce((sum, task) => sum + task.estimateMin, 0)
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at)).map((row) => row.item)
}
