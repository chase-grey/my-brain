import { takesReminder } from './remind'
import type { Domain, Priority, Task } from './types'

/** What the chips above the quick-add field hold. A chip is lit once its value is set. */
export type QuickChoice = {
  dueDate?: string
  estimateMin?: number
  priority?: Priority
  projectId?: string
  starred?: boolean
  remindAt?: string
}

/** The lengths offered as chips; any other is typed under custom. */
export const quickTimes = [15, 30, 60, 120] as const
/** The time a quick task takes when its time chip was left alone. */
export const quickDefaultMin = 30

export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

/** Next week starts on the coming monday, as in To Do. */
export function nextWeek(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  return addDays(day, ((8 - weekday) % 7) || 7)
}

export function dueShortcuts(day: string): { label: string; value: string }[] {
  return [
    { label: 'today', value: day },
    { label: 'tomorrow', value: addDays(day, 1) },
    { label: 'next week', value: nextWeek(day) },
  ]
}

/** The screens that carry the bar at their foot. Never today: it stays short, and the new button is how a task is added there. */
export function quickAddOn(view: string): boolean {
  return view === 'tasks'
}

/** What the screen it is added from fills in: the project inside one. */
export function quickDefaults({ from, projectId }: { from: 'tasks' | 'project'; day: string; projectId?: string }): QuickChoice {
  if (from === 'project' && projectId) return { projectId }
  return {}
}

/** Whether any chip is lit. */
export function anyChip(choice: QuickChoice): boolean {
  return Boolean(choice.dueDate || choice.estimateMin || choice.priority || choice.projectId || choice.starred || choice.remindAt)
}

/**
 * The task a quick add makes. With no chip lit it waits under new to sort, as a task added with no details does;
 * a lit chip is his word on it, so it is sorted. A star keeps it on today (`pinned`), and a reminder is personal only.
 */
export function quickTask({ title, domain, choice, id }: { title: string; domain: Domain; choice: QuickChoice; id: string }): Task | undefined {
  const clean = title.trim()
  if (!clean) return undefined
  const estimateMin = choice.estimateMin ?? quickDefaultMin
  const sorted = anyChip(choice)
  return {
    id, taskId: id, domain, title: clean, completed: false,
    dueDate: choice.dueDate || undefined,
    remindAt: takesReminder({ domain }) && choice.remindAt ? choice.remindAt : undefined,
    estimateMin, originalEstimateMin: estimateMin,
    priority: choice.priority ?? 3, energy: 'shallow',
    place: domain === 'work' ? ['office'] : undefined,
    projectId: choice.projectId || undefined,
    pinned: choice.starred ?? false, carries: 0,
    metadataComplete: sorted,
  }
}
