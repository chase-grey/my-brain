import type { CalendarBlock } from '../data/calendarGraphProvider'
import { addDays } from './calendar'
import type { FromEvent, Task } from './types'

// Calendar rules (issue #84). A rule names words an event's title holds (a hold for guests: "guests, visit") and the
// tasks each event like that needs, each some days before it, on the day or some days after. A matching event makes
// its tasks by itself; an event that moves moves them, and one deleted or renamed away takes the open ones with it.
// A rule can be changed, paused (nothing new is made, what was made stays) or deleted (its open tasks go).
// Rules ride to every device in settings.json (`calendarRules`), as JSON.

export type RuleTask = { id: string; title: string; /** Days from the event: -7 a week before, 0 the day of, 2 two days after. */ offsetDays: number }
export type CalendarRule = { id: string; match: string; tasks: RuleTask[]; paused?: boolean }

/** How far from its event a task can be. */
export const maxDaysBefore = 60
export const maxDaysAfter = 30
/** A task is made once its day is this close, so the list does not fill months ahead. */
export const leadDays = 7
/** What was made is remembered this long after its event, so a task he deleted is not made again. */
const madeKeptDays = 60

const text = (value: unknown) => typeof value === 'string' ? value : ''
const clampOffset = (value: unknown) => {
  const days = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
  return Math.max(-maxDaysBefore, Math.min(maxDaysAfter, days))
}

/** The rules as settings keep them. Anything unreadable is left out. */
export function calendarRules(kept: string): CalendarRule[] {
  let value: unknown
  try {
    value = JSON.parse(kept || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): CalendarRule[] => {
    if (!entry || typeof entry !== 'object') return []
    const rule = entry as Record<string, unknown>
    const id = text(rule.id)
    if (!id) return []
    const tasks = Array.isArray(rule.tasks) ? rule.tasks.flatMap((item): RuleTask[] => {
      if (!item || typeof item !== 'object') return []
      const task = item as Record<string, unknown>
      const title = text(task.title).trim()
      return text(task.id) && title ? [{ id: text(task.id), title, offsetDays: clampOffset(task.offsetDays) }] : []
    }) : []
    return [{ id, match: text(rule.match), tasks, ...(rule.paused === true ? { paused: true } : {}) }]
  })
}

/** The rules as settings keep them. No rules is `[]`, never blank, so a rule deleted on one device leaves the others too. */
export function keptRules(rules: CalendarRule[]): string {
  return JSON.stringify(rules)
}

/** A rule saved from its sheet: in its place when it is there, at the end when it is new. Lines with no title are dropped. */
export function withRule(rules: CalendarRule[], rule: CalendarRule): CalendarRule[] {
  const clean: CalendarRule = { ...rule, match: rule.match.trim(), tasks: rule.tasks.flatMap((task) => task.title.trim() ? [{ ...task, title: task.title.trim(), offsetDays: clampOffset(task.offsetDays) }] : []) }
  return rules.some((item) => item.id === rule.id) ? rules.map((item) => item.id === rule.id ? clean : item) : [...rules, clean]
}

export function withoutRule(rules: CalendarRule[], id: string): CalendarRule[] {
  return rules.filter((rule) => rule.id !== id)
}

/** Paused makes nothing new and keeps what it made; resumed carries on. */
export function withPaused(rules: CalendarRule[], id: string, paused: boolean): CalendarRule[] {
  return rules.map((rule) => {
    if (rule.id !== id) return rule
    const { paused: _was, ...rest } = rule
    return paused ? { ...rest, paused: true } : rest
  })
}

/** The words a rule looks for: each phrase between commas, any one of them is enough. */
export function matchWords(match: string): string[] {
  return match.split(',').map((word) => word.trim().toLowerCase()).filter(Boolean)
}

export function ruleMatches(rule: Pick<CalendarRule, 'match'>, subject: string): boolean {
  const title = (subject ?? '').toLowerCase()
  return matchWords(rule.match).some((word) => title.includes(word))
}

/** "a week before", "3 days before", "the day of", "1 day after". */
export function offsetLabel(days: number): string {
  if (days === 0) return 'the day of'
  if (days === -7) return 'a week before'
  const count = Math.abs(days)
  return `${count} ${count === 1 ? 'day' : 'days'} ${days < 0 ? 'before' : 'after'}`
}

/** The days to read from the calendar for these rules: far enough back for a task after, far enough ahead for one before. */
export function rulesWindow(rules: CalendarRule[], today: string): { start: string; end: string } {
  const offsets = rules.flatMap((rule) => rule.tasks.map((task) => task.offsetDays))
  const before = Math.max(0, ...offsets.map((days) => -days))
  const after = Math.max(0, ...offsets)
  return { start: addDays(today, -after), end: addDays(today, before + leadDays + 1) }
}

export const ruleTaskKey = (from: Pick<FromEvent, 'rule' | 'task' | 'event'>): string => `${from.rule}|${from.task}|${from.event}`

export type PlannedTask = { from: FromEvent; title: string; dueDate: string }

const eventDay = (event: Pick<CalendarBlock, 'start'>) => event.start.slice(0, 10)

/**
 * The task each rule wants for each event it matches. One whose day has gone by is due today while its event is still
 * ahead, and is not wanted once the event is over too. None is wanted more than `leadDays` before its day.
 */
export function plannedTasks(rules: CalendarRule[], events: CalendarBlock[], today: string): PlannedTask[] {
  const soonest = addDays(today, leadDays)
  const seen = new Set<string>()
  return rules.filter((rule) => !rule.paused).flatMap((rule) => events.filter((event) => ruleMatches(rule, event.subject)).flatMap((event) => {
    if (seen.has(`${rule.id}|${event.id}`)) return []
    seen.add(`${rule.id}|${event.id}`)
    const on = eventDay(event)
    return rule.tasks.flatMap((task): PlannedTask[] => {
      const due = addDays(on, task.offsetDays)
      const dueDate = due >= today ? due : on >= today ? today : undefined
      if (!dueDate || dueDate > soonest) return []
      return [{ from: { rule: rule.id, task: task.id, event: event.id, on }, title: task.title, dueDate }]
    })
  }))
}

export type RulePlan = {
  create: Task[]
  /** An open task whose event moved, or whose rule's wording changed. */
  move: { id: string; title: string; dueDate: string; fromEvent: FromEvent }[]
  remove: string[]
  /** Every task made for an event, by its key, with the day of its event. */
  made: Record<string, string>
}

/** The task a rule makes: sorted, with the day it is due and nothing else chosen. */
export function ruleTask(planned: PlannedTask, id: string, now: string): Task {
  return {
    id, taskId: id, domain: 'personal', title: planned.title, completed: false, dueDate: planned.dueDate, createdAt: now,
    estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0,
    metadataComplete: true, fromEvent: planned.from,
  }
}

/**
 * What the rules ask of the tasks, given the events read for `window` (start included, end not).
 *
 * - A planned task with none made is made, unless one was made before: that one he deleted, and it stays deleted.
 * - An open task whose event moved, or whose rule's words changed, follows.
 * - An open task is taken away when its rule or its line in the rule is deleted, or when its event was inside the
 *   days read and is gone or no longer matches. A paused rule keeps what it made. A finished task is never touched.
 * - Two made for the same event (two devices at once) become one.
 */
export function reconcileRuleTasks(input: {
  tasks: Task[]
  rules: CalendarRule[]
  events: CalendarBlock[]
  today: string
  window: { start: string; end: string }
  made?: Record<string, string>
  makeId: () => string
  now: string
}): RulePlan {
  const { tasks, rules, events, today, window } = input
  const planned = plannedTasks(rules, events, today)
  const byKey = new Map(planned.map((item) => [ruleTaskKey(item.from), item]))
  const rulesById = new Map(rules.map((rule) => [rule.id, rule]))
  const eventsById = new Map(events.map((event) => [event.id, event]))
  const made: Record<string, string> = { ...(input.made ?? {}) }
  const groups = new Map<string, Task[]>()
  for (const task of tasks) {
    if (task.domain !== 'personal' || !task.fromEvent) continue
    const key = ruleTaskKey(task.fromEvent)
    groups.set(key, [...(groups.get(key) ?? []), task])
  }

  const wanted = (from: FromEvent): boolean => {
    const rule = rulesById.get(from.rule)
    if (!rule || !rule.tasks.some((task) => task.id === from.task)) return false
    if (rule.paused) return true
    const event = eventsById.get(from.event)
    if (event) return ruleMatches(rule, event.subject)
    return !(from.on >= window.start && from.on < window.end)
  }

  const remove: string[] = []
  const move: RulePlan['move'] = []
  for (const [key, group] of groups) {
    const keep = group.find((task) => task.completed) ?? group[0]
    for (const task of group) if (task !== keep && !task.completed) remove.push(task.id)
    made[key] = keep.fromEvent!.on
    if (keep.completed) continue
    const plan = byKey.get(key)
    if (plan) {
      if (plan.dueDate !== keep.dueDate || plan.title !== keep.title || plan.from.on !== keep.fromEvent!.on) move.push({ id: keep.id, title: plan.title, dueDate: plan.dueDate, fromEvent: plan.from })
      continue
    }
    if (!wanted(keep.fromEvent!)) {
      remove.push(keep.id)
      delete made[key]
    }
  }

  const create: Task[] = []
  for (const [key, plan] of byKey) {
    if (groups.has(key) || made[key]) continue
    create.push(ruleTask(plan, input.makeId(), input.now))
    made[key] = plan.from.on
  }

  const oldest = addDays(today, -madeKeptDays)
  for (const [key, on] of Object.entries(made)) if (on < oldest) delete made[key]
  return { create, move, remove, made }
}

const madeKey = 'my-brain.personal.calendar-rule-made.v1'

export function loadMadeRuleTasks(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): Record<string, string> {
  try {
    const value = JSON.parse(storage?.getItem(madeKey) ?? '{}') as unknown
    return value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([, on]) => typeof on === 'string')) as Record<string, string> : {}
  } catch {
    return {}
  }
}

export function saveMadeRuleTasks(made: Record<string, string>, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try {
    storage?.setItem(madeKey, JSON.stringify(made))
  } catch {
    // Without storage the tasks themselves still keep an event from making its tasks twice.
  }
}
