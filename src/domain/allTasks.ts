import { compareCandidates, endOfWeek } from './personalNow'
import { stepsLeftMin, type StepFields } from './projectSteps'
import { remindedBy } from './remind'
import { repeatLabel } from './routine'
import { priorityLabels } from './taskGuess'
import type { Domain, Project, Task } from './types'
import { shortDate, weekday } from '../format'

/**
 * The tasks screen: every task of a space still to do, by when it is due (AGENTS.md, "all tasks").
 * Today stays short; this is where the rest is seen.
 */

export type TaskGroupId = 'overdue' | 'today' | 'week' | 'later' | 'undated' | 'sort' | 'routines'

export type TaskGroup = { id: TaskGroupId; title: string; tasks: Task[] }

/** In the order the screen shows them. */
const groupTitles: [TaskGroupId, string][] = [
  ['overdue', 'overdue'],
  ['today', 'today'],
  ['week', 'this week'],
  ['later', 'later'],
  ['undated', 'no date'],
  ['sort', 'new to sort'],
  ['routines', 'routines'],
]

/**
 * The day a task is read by on this screen: its due date, or else a later day it was placed on. A day placed on
 * that has come is not one: sorting stamps the day it was sorted, so it says nothing about when the task is for.
 */
export function scheduledDay(task: Task, today: string): string | undefined {
  if (task.dueDate) return task.dueDate
  return task.planDate && task.planDate > today ? task.planDate : undefined
}

/** Which group a task is in, or none: a finished task, a store item (stores has those) and one handed to someone else are not here. */
export function groupOf(task: Task, today: string, domain: Domain): TaskGroupId | undefined {
  if (task.domain !== domain || task.storeType || task.kind === 'delegated' || task.triageForTaskId) return undefined
  if (task.recurrence) return 'routines'
  if (task.completed) return undefined
  if (task.metadataComplete === false) return 'sort'
  const day = scheduledDay(task, today)
  if (day && day < today) return 'overdue'
  if (day === today || remindedBy(task, today)) return 'today'
  if (!day) return 'undated'
  return day <= endOfWeek(today) ? 'week' : 'later'
}
const windowOrder = { morning: 0, day: 1, anytime: 2, evening: 3 }

/** Every task of the space still to do, in its group. A group with nothing in it is left out. `query` keeps the titles that hold those words. */
export function taskGroups(tasks: Task[], today: string, domain: Domain, query = ''): TaskGroup[] {
  const words = query.trim().toLowerCase()
  const byDue = (a: Task, b: Task) => (scheduledDay(a, today) ?? '').localeCompare(scheduledDay(b, today) ?? '') || compareCandidates(a, b)
  const held = new Map<TaskGroupId, Task[]>()
  for (const task of tasks) {
    const group = groupOf(task, today, domain)
    if (!group || (words && !task.title.toLowerCase().includes(words))) continue
    held.set(group, [...(held.get(group) ?? []), task])
  }
  return groupTitles.flatMap(([id, title]) => {
    const found = held.get(id)
    if (!found) return []
    // New to sort keeps the order it arrived in, as on today.
    const sorted = id === 'sort' ? found
      : id === 'routines' ? [...found].sort((a, b) => windowOrder[a.timeWindow ?? 'anytime'] - windowOrder[b.timeWindow ?? 'anytime'] || a.title.localeCompare(b.title))
        : id === 'undated' || id === 'today' ? [...found].sort(compareCandidates)
          : [...found].sort(byDue)
    return [{ id, title, tasks: sorted }]
  })
}

/**
 * A project's tasks still to do, read the way the tasks screen reads them: overdue, today, this week, later, no
 * date, then new to sort. Routines are left out, since they are never finished.
 */
export function projectTasks(tasks: Task[], projectId: string, today: string, domain: Domain): { task: Task; group: TaskGroupId }[] {
  return taskGroups(tasks.filter((task) => task.projectId === projectId), today, domain)
    .filter((group) => group.id !== 'routines')
    .flatMap((group) => group.tasks.map((task) => ({ task, group: group.id })))
}

/** How long a project's work still takes: its open steps and its open tasks (AGENTS.md, "project steps"). */
export function projectLeftMin(state: StepFields, tasks: Task[], projectId: string, today: string, domain: Domain): number {
  return stepsLeftMin(state, projectId) + projectTasks(tasks, projectId, today, domain).reduce((sum, item) => sum + item.task.estimateMin, 0)
}

/** The line under a task's title: when it is due, how much it matters when that is not normal, its project, and the day it is hidden until. */
export function taskLine(task: Task, group: TaskGroupId, today: string, projects: Pick<Project, 'id' | 'title'>[]): string | undefined {
  const day = scheduledDay(task, today)
  const line = [
    day && (group === 'week' ? weekday(day) : group === 'overdue' || group === 'later' ? shortDate(day) : undefined),
    group === 'routines' && repeatLabel(task),
    group !== 'sort' && task.priority !== 3 && priorityLabels[task.priority],
    projects.find((project) => project.id === task.projectId)?.title,
    task.hiddenUntil && task.hiddenUntil > today && `hidden until ${shortDate(task.hiddenUntil)}`,
  ].filter(Boolean).join(' · ')
  return line || undefined
}
