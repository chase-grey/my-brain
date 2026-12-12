import { localDay } from './doneToday'
import { RING_DOMAINS } from './lifeRing'
import { stepIdOf, type ProjectStep } from './projectSteps'
import { addDays } from './routine'
import { itemStores } from './shopping'
import type { Activity, Domain, LifeDomain, Project, Task } from './types'

/**
 * What was ticked off this week, for the this-week card on progress (issue #87): tasks, project steps, store
 * items and routines from monday to today on this device's clock, put in groups. A task in a project goes under
 * the life area its project serves, or the project when it serves none; then to buy, routines and other.
 */

export type DoneItem = { id: string; title: string; /** A moment, or a day for a routine. */ at: string }
export type DoneGroup = { label: string; items: DoneItem[] }

/** The monday of the week a day falls in. */
export function weekStartOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
  return addDays(day, -((weekday + 6) % 7))
}

export const OTHER = 'other'
export const TO_BUY = 'to buy'
export const ROUTINES = 'routines'

export function doneThisWeek(tasks: Task[], activities: Activity[], projects: Project[], steps: ProjectStep[], today: string, domain: Domain): DoneGroup[] {
  const monday = weekStartOf(today)
  const inWeek = (day: string) => day >= monday && day <= today
  const groups = new Map<string, DoneItem[]>()
  const add = (label: string, item: DoneItem) => groups.set(label, [...(groups.get(label) ?? []), item])
  const projectLabel = (id?: string) => {
    const project = id ? projects.find((item) => item.id === id) : undefined
    return project ? project.servesDomain ?? project.title : undefined
  }

  // The newest completion of each task; one reopened since is not counted.
  const latest = new Map<string, Activity>()
  for (const item of activities) {
    if (item.kind !== 'task-completed' || !item.taskId || item.domain !== domain || !inWeek(localDay(item.occurredAt))) continue
    const had = latest.get(item.taskId)
    if (!had || had.occurredAt < item.occurredAt) latest.set(item.taskId, item)
  }
  for (const [taskId, item] of latest) {
    const stepId = stepIdOf(taskId)
    if (stepId) {
      const step = steps.find((entry) => entry.id === stepId)
      if (!step?.doneAt) continue
      add(projectLabel(step.projectId) ?? OTHER, { id: taskId, title: step.title, at: item.occurredAt })
      continue
    }
    const task = tasks.find((entry) => entry.id === taskId)
    if (!task || task.recurrence || !task.completed || task.domain !== domain || task.kind === 'delegated') continue
    add(projectLabel(task.projectId ?? item.projectId) ?? (itemStores(task).length ? TO_BUY : OTHER), { id: taskId, title: task.title, at: item.occurredAt })
  }

  // A routine counts once for each day of the week it was done.
  for (const task of tasks) {
    if (!task.recurrence || task.domain !== domain) continue
    const days = new Set([...(task.doneDays ?? []), ...(task.lastCompletedDate ? [task.lastCompletedDate] : [])])
    for (const day of days) if (inWeek(day)) add(projectLabel(task.projectId) ?? ROUTINES, { id: `${task.id}:${day}`, title: task.title, at: day })
  }

  const rank = (label: string) => {
    const area = RING_DOMAINS.indexOf(label as LifeDomain)
    return area >= 0 ? area : label === OTHER ? 30 : label === ROUTINES ? 20 : label === TO_BUY ? 19 : 10
  }
  return [...groups].map(([label, items]) => ({ label, items: items.sort((a, b) => b.at.localeCompare(a.at)) }))
    .sort((a, b) => rank(a.label) - rank(b.label) || b.items.length - a.items.length || a.label.localeCompare(b.label))
}

/**
 * Each slice's percent at the start of the week, kept on this device. The last reading seen before monday is
 * how the slice stood when the week began; until a reading from before the week is kept, the first seen this
 * week stands in for it.
 */
export type SliceWeek = { weekStart: string; start: Record<string, number>; last: Record<string, number> }

const sameFills = (a: Record<string, number>, b: Record<string, number>) => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** The record after a reading of the slices now; the same object when nothing changed. */
export function nextSliceWeek(previous: SliceWeek | undefined, today: string, fills: Record<string, number>): SliceWeek {
  const weekStart = weekStartOf(today)
  if (!previous || previous.weekStart > weekStart) return { weekStart, start: fills, last: fills }
  if (previous.weekStart !== weekStart) return { weekStart, start: previous.last, last: fills }
  // A slice that had no reading when the week began starts from its first one this week.
  const start = { ...fills, ...previous.start }
  if (sameFills(previous.last, fills) && sameFills(previous.start, start)) return previous
  return { weekStart, start, last: fills }
}

export type SliceChange = { slice: string; from: number; to: number }

/** How each slice with a reading now has moved since the week began, in the wheel's order. */
export function sliceChanges(week: SliceWeek, fills: Record<string, number>, order: string[]): SliceChange[] {
  return order.flatMap((slice) => fills[slice] === undefined ? [] : [{ slice, from: week.start[slice] ?? fills[slice], to: fills[slice] }])
}

const storageKey = 'my-brain.personal.slice-week.v1'

export function loadSliceWeek(): SliceWeek | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as SliceWeek | null
    return stored && typeof stored.weekStart === 'string' && stored.start && stored.last ? stored : undefined
  } catch {
    return undefined
  }
}

export function saveSliceWeek(week: SliceWeek): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(week))
  } catch {
    // Kept for this visit only.
  }
}
