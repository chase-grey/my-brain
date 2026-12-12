import { isHere, type SavedPlace } from './places'
import type { HabitEntry, Place, Recurrence, Task } from './types'

/**
 * A repeating task (AGENTS.md, "repeating tasks"): when it is due, the days it was done, its streak and
 * freezes, and the record that carries it to the other devices.
 */

/** Done days are kept this long, and a streak is counted no further back. */
export const keptDays = 400
/** A freeze is earned for each run of this many due days done, and no more than `freezesHeld` wait at once. */
export const freezeEvery = 7
export const freezesHeld = 2

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10)
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

type Rule = Pick<Task, 'recurrence' | 'repeatEvery' | 'repeatOn' | 'repeatFrom'>

/** Whether a repeating task is due on a day. Before the day its rule began it is never due. */
export function dueOn(task: Rule, day: string): boolean {
  if (!task.recurrence) return false
  if (task.repeatFrom && day < task.repeatFrom) return false
  if (task.recurrence === 'daily') return true
  if (task.recurrence === 'weekdays-135') return [1, 3, 5].includes(weekdayOf(day))
  if (task.recurrence === 'days') return (task.repeatOn ?? []).includes(weekdayOf(day))
  const every = Math.max(1, task.repeatEvery ?? 1)
  return (dayNumber(day) - dayNumber(task.repeatFrom ?? day)) % every === 0
}

function doneSet(task: Pick<Task, 'doneDays' | 'lastCompletedDate'>): Set<string> {
  return new Set([...(task.doneDays ?? []), ...(task.lastCompletedDate ? [task.lastCompletedDate] : [])])
}

export function doneOn(task: Pick<Task, 'doneDays' | 'lastCompletedDate'>, day: string): boolean {
  return doneSet(task).has(day)
}

/** Ticks a day, or takes the tick back. The days are what the streak is counted from. */
export function withTick(task: Task, day: string, at = new Date().toISOString()): Task {
  const floor = addDays(day, -keptDays)
  const had = doneSet(task)
  const days = [...had].filter((item) => item !== day && item > floor)
  if (!had.has(day)) days.push(day)
  days.sort()
  return { ...task, doneDays: days, lastCompletedDate: days[days.length - 1], changedAt: at }
}

/** done: ticked. missed: due and not done. frozen: missed, and a freeze kept the streak. off: not due. open: due today, not done yet. */
export type DayState = 'done' | 'missed' | 'frozen' | 'off' | 'open'
export type Streak = { streak: number; freezes: number; days: { day: string; state: DayState }[] }

/**
 * The streak as of today: due days done in a row. A missed day spends a freeze when one is held and ends the
 * streak when none is. Today not yet done ends nothing. A day done when it was not due shows as done and
 * counts for nothing.
 */
export function streakOf(task: Task, today: string): Streak {
  const done = doneSet(task)
  const first = task.repeatFrom ?? [...done].sort()[0] ?? today
  const floor = addDays(today, -keptDays)
  let streak = task.streakCarry?.streak ?? 0
  let freezes = task.streakCarry?.freezes ?? 0
  let run = 0
  const days: Streak['days'] = []
  for (let day = first > floor ? first : floor; day <= today; day = addDays(day, 1)) {
    const due = dueOn(task, day)
    if (done.has(day)) {
      if (due) {
        streak += 1
        run += 1
        if (run % freezeEvery === 0 && freezes < freezesHeld) freezes += 1
      }
      days.push({ day, state: 'done' })
    } else if (!due) days.push({ day, state: 'off' })
    else if (day === today) days.push({ day, state: 'open' })
    else if (freezes > 0) {
      freezes -= 1
      days.push({ day, state: 'frozen' })
    } else {
      streak = 0
      run = 0
      days.push({ day, state: 'missed' })
    }
  }
  return { streak, freezes, days }
}

/** How many of the due days in the last `span` days were done. Today counts only once it is done. */
export function keptOf(task: Task, today: string, span = 28): { kept: number; due: number } {
  const from = addDays(today, -(span - 1))
  const days = streakOf(task, today).days.filter((item) => item.day >= from && item.state !== 'off' && item.state !== 'open' && (item.state !== 'done' || dueOn(task, item.day)))
  return { kept: days.filter((item) => item.state === 'done').length, due: days.length }
}

/** The last `count` days ending today, oldest first, for the grid. A day before the task began is off. */
export function lastDays(task: Task, today: string, count = 35): Streak['days'] {
  const known = new Map(streakOf(task, today).days.map((item) => [item.day, item.state]))
  return Array.from({ length: count }, (_, index) => {
    const day = addDays(today, index - count + 1)
    return { day, state: known.get(day) ?? 'off' }
  })
}

/** How often, in the form's words. */
export function repeatLabel(task: Rule): string {
  if (task.recurrence === 'daily') return 'every day'
  if (task.recurrence === 'weekdays-135') return 'mon, wed, fri'
  if (task.recurrence === 'days') {
    const on = [...new Set(task.repeatOn ?? [])].sort()
    return on.length === 7 ? 'every day' : on.map((day) => dayNames[day]).join(', ')
  }
  const every = Math.max(1, task.repeatEvery ?? 1)
  return every === 1 ? 'every day' : every === 2 ? 'every other day' : every === 7 ? 'every week' : `every ${every} days`
}

export const repeatOptions = [
  { value: 'no', label: 'no' },
  { value: '1', label: 'every day' },
  { value: '2', label: 'every other day' },
  { value: '3', label: 'every 3 days' },
  { value: '7', label: 'every week' },
  { value: 'days', label: 'certain days' },
]
export const weekdayOptions = [1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: String(day), label: dayNames[day] }))

/** The form's choice for a task as it stands, and the weekdays that go with it. */
export function repeatChoice(task?: Rule): { choice: string; on: number[] } {
  if (!task?.recurrence) return { choice: 'no', on: [] }
  if (task.recurrence === 'daily') return { choice: '1', on: [] }
  if (task.recurrence === 'weekdays-135') return { choice: 'days', on: [1, 3, 5] }
  if (task.recurrence === 'days') return { choice: 'days', on: task.repeatOn ?? [] }
  return { choice: String(Math.max(1, task.repeatEvery ?? 1)), on: [] }
}

/** The rule a choice on the form stands for. Certain days with no day picked is no rule. */
export function ruleFor(choice: string, on: number[]): Pick<Task, 'recurrence' | 'repeatEvery' | 'repeatOn'> {
  if (choice === 'days') return on.length ? { recurrence: 'days', repeatOn: [...new Set(on)].sort() } : {}
  const every = Number(choice)
  if (!Number.isInteger(every) || every < 1) return {}
  return every === 1 ? { recurrence: 'daily' } : { recurrence: 'every', repeatEvery: every }
}

/**
 * A task under a rule. A new rule begins today, and the streak and freezes held under the old one are carried
 * into it, so changing how often never throws a streak away. The same rule changes nothing.
 */
export function withRule(task: Task, rule: Pick<Task, 'recurrence' | 'repeatEvery' | 'repeatOn'>, today: string): Task {
  const key = (item: Rule) => item.recurrence ? repeatLabel(item) : 'no'
  if (key(task) === key(rule)) return task
  const { recurrence: _was, repeatEvery: _every, repeatOn: _on, streakCarry: _carry, ...rest } = task
  if (!rule.recurrence) return rest
  // Up to yesterday: today's tick is counted again under the new rule.
  const held = task.recurrence ? streakOf(task, addDays(today, -1)) : undefined
  return { ...rest, ...rule, repeatFrom: today, ...(held && (held.streak || held.freezes) ? { streakCarry: { streak: held.streak, freezes: held.freezes } } : {}) }
}

/**
 * A repeating task with places is on today only at one of them, a saved place of his own as well as home, work or
 * out (`spot`, issue #82). One with none is on today anywhere.
 */
export function routineHere(task: Pick<Task, 'place' | 'spots'>, place: Place, spot?: string, known?: SavedPlace[]): boolean {
  return isHere(task, place, spot, known)
}

/** The streak as a row says it, once there is one worth saying. */
export function streakLine(task: Task, today: string): string | undefined {
  if (!task.recurrence) return undefined
  const { streak } = streakOf(task, today)
  return streak > 1 ? `${streak} day streak` : undefined
}

/**
 * The owner's vitamins, which were a card of their own until 2026-12-10 and are repeating tasks now. The days
 * ticked on that card come along, so the streak starts from what was done.
 */
export function careRoutines(entries: HabitEntry[] = []): Task[] {
  const routine = (id: string, part: string, title: string, rule: Pick<Task, 'recurrence' | 'repeatEvery'>): Task => ({
    id, taskId: id, domain: 'personal', title, completed: false, estimateMin: 2, originalEstimateMin: 2, priority: 3, energy: 'shallow',
    place: ['home'], timeWindow: 'morning', kind: 'habit', pinned: false, carries: 0, metadataComplete: true,
    ...rule, repeatFrom: '2026-09-03',
    doneDays: [...new Set(entries.filter((entry) => entry.habitId === 'vitamins' && entry.completedPartIds?.includes(part)).map((entry) => entry.date))].sort(),
  })
  return [
    routine('care-multivitamin', 'multivitamin', 'multivitamin', { recurrence: 'daily' }),
    routine('care-iron', 'iron', 'iron', { recurrence: 'every', repeatEvery: 2 }),
  ]
}

/** One repeating task as the account holds it. A deleted one is a record too, so no device brings it back. */
export type RoutineRecord = { id: string; at: string; deleted?: true; task?: Task }
/** Deleted repeating tasks: id to the moment each was deleted. */
export type Gone = Record<string, string>

const recurrences: Recurrence[] = ['daily', 'weekdays-135', 'every', 'days']

function isRecord(value: unknown): value is RoutineRecord {
  const item = value as RoutineRecord | null
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.at !== 'string') return false
  if (item.deleted === true) return true
  const task = item.task
  return Boolean(task) && typeof task === 'object' && task!.id === item.id && task!.domain === 'personal' && typeof task!.title === 'string' && recurrences.includes(task!.recurrence as Recurrence)
}

/** What this device holds: its personal repeating tasks and the ones it deleted. */
export function routineRecords(tasks: Task[], gone: Gone): RoutineRecord[] {
  return [
    ...tasks.filter((task) => task.domain === 'personal' && task.recurrence).map((task) => ({ id: task.id, at: task.changedAt ?? '', task })),
    ...Object.entries(gone).map(([id, at]) => ({ id, at, deleted: true as const })),
  ]
}

/**
 * This device's repeating tasks with the account's folded in. The record made last stands, one task at a time,
 * so two devices that changed different tasks both keep theirs. `unsent` is what this device holds that the
 * account does not: it goes up, and nothing is dropped for having failed to send.
 */
export function mergeRoutines(tasks: Task[], gone: Gone, remote: unknown[]): { tasks: Task[]; gone: Gone; unsent: RoutineRecord[] } {
  const account = new Map(remote.filter(isRecord).map((item) => [item.id, item]))
  const mine = new Map(routineRecords(tasks, gone).map((item) => [item.id, item]))
  let next = tasks
  const nextGone = { ...gone }
  for (const theirs of account.values()) {
    const held = mine.get(theirs.id)
    if (held && held.at > theirs.at) continue
    if (held && held.at === theirs.at && Boolean(held.deleted) === Boolean(theirs.deleted)) continue
    next = next.filter((task) => task.id !== theirs.id)
    if (theirs.deleted) nextGone[theirs.id] = theirs.at
    else {
      delete nextGone[theirs.id]
      next = [...next, theirs.task!]
    }
  }
  const unsent = [...mine.values()].filter((item) => {
    const theirs = account.get(item.id)
    return !theirs || item.at > theirs.at
  })
  return { tasks: next, gone: nextGone, unsent }
}

export function routineEntries(records: RoutineRecord[]): { entityType: 'routine'; entityId: string; op: 'set'; value: RoutineRecord; occurredAt?: string }[] {
  return records.map((record) => ({ entityType: 'routine' as const, entityId: record.id, op: 'set' as const, value: record, ...(record.at ? { occurredAt: record.at } : {}) }))
}
