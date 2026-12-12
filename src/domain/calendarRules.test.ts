import { describe, expect, it } from 'vitest'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import { taskMetadata } from '../data/personalTaskSync'
import {
  calendarRules, keptRules, leadDays, loadMadeRuleTasks, offsetLabel, plannedTasks, reconcileRuleTasks, ruleMatches, ruleTaskKey, rulesWindow, saveMadeRuleTasks,
  withPaused, withRule, withoutRule, type CalendarRule,
} from './calendarRules'
import type { Task } from './types'

const today = '2026-12-12'
const guests: CalendarRule = {
  id: 'guests',
  match: 'guests, visit',
  tasks: [
    { id: 'groceries', title: 'grocery shopping', offsetDays: -7 },
    { id: 'bathroom', title: 'clean the bathroom', offsetDays: -2 },
    { id: 'sheets', title: 'set out sheets, blankets, pillows and towels', offsetDays: 0 },
  ],
}
const event = (id: string, subject: string, day: string): CalendarBlock => ({ id, subject, start: `${day}T00:00:00`, end: `${day}T23:59:00`, isAllDay: false })
const window = rulesWindow([guests], today)
let ids = 0
const makeId = () => `made-${++ids}`
const now = '2026-12-12T09:00:00.000Z'

function run(tasks: Task[], events: CalendarBlock[], rules: CalendarRule[] = [guests], made: Record<string, string> = {}) {
  return reconcileRuleTasks({ tasks, rules, events, today, window, made, makeId, now })
}

describe('calendar rules', () => {
  it('matches an event whose title holds any of the words, whatever the casing', () => {
    expect(ruleMatches(guests, 'Hold: Guests visiting')).toBe(true)
    expect(ruleMatches(guests, 'Mom visit')).toBe(true)
    expect(ruleMatches(guests, 'Dentist')).toBe(false)
    expect(ruleMatches({ match: ' , ' }, 'anything')).toBe(false)
  })

  it('says each offset the way a person would', () => {
    expect(offsetLabel(-7)).toBe('a week before')
    expect(offsetLabel(-1)).toBe('1 day before')
    expect(offsetLabel(0)).toBe('the day of')
    expect(offsetLabel(3)).toBe('3 days after')
  })

  it('makes each of the rule\'s tasks relative to the event: a week before, two days before, the day of', () => {
    const plan = run([], [event('visit-1', 'Guests visiting', '2026-12-19')])
    expect(plan.create.map((task) => [task.title, task.dueDate])).toEqual([
      ['grocery shopping', '2026-12-12'],
      ['clean the bathroom', '2026-12-17'],
      ['set out sheets, blankets, pillows and towels', '2026-12-19'],
    ])
    expect(plan.create.every((task) => task.domain === 'personal' && task.metadataComplete && !task.completed)).toBe(true)
    expect(plan.create[0].fromEvent).toEqual({ rule: 'guests', task: 'groceries', event: 'visit-1', on: '2026-12-19' })
    expect(Object.keys(plan.made)).toHaveLength(3)
  })

  it('takes any number of tasks and offsets after the event', () => {
    const rule: CalendarRule = { id: 'r', match: 'party', tasks: [{ id: 'a', title: 'take the trash out', offsetDays: 1 }, { id: 'b', title: 'thank you notes', offsetDays: 3 }] }
    const planned = plannedTasks([rule], [event('p', 'Party', '2026-12-11')], today)
    expect(planned.map((item) => [item.title, item.dueDate])).toEqual([['take the trash out', '2026-12-12'], ['thank you notes', '2026-12-14']])
    expect(rulesWindow([rule], today).start).toBe('2026-12-09')
  })

  it('makes a task due today when its day went by and the event is still ahead, and none once the event is over', () => {
    expect(plannedTasks([guests], [event('v', 'visit', '2026-12-14')], today).map((item) => item.dueDate)).toEqual(['2026-12-12', '2026-12-12', '2026-12-14'])
    expect(plannedTasks([guests], [event('v', 'visit', '2026-12-10')], today)).toEqual([])
  })

  it('waits until a task is within a week of its day before making it', () => {
    const far = plannedTasks([guests], [event('v', 'visit', '2027-01-30')], today)
    expect(far).toEqual([])
    const soon = plannedTasks([guests], [event('v', 'visit', '2026-12-26')], today)
    expect(soon.map((item) => item.title)).toEqual(['grocery shopping'])
    expect(soon[0].dueDate <= '2026-12-19').toBe(true)
    expect(leadDays).toBe(7)
    expect(window.end > '2026-12-26').toBe(true)
  })

  it('makes nothing twice: not for a task already there, and not again for one he deleted', () => {
    const first = run([], [event('visit-1', 'Guests visiting', '2026-12-19')])
    expect(run(first.create, [event('visit-1', 'Guests visiting', '2026-12-19')]).create).toEqual([])
    const deleted = run([], [event('visit-1', 'Guests visiting', '2026-12-19')], [guests], first.made)
    expect(deleted.create).toEqual([])
    expect(deleted.remove).toEqual([])
  })

  it('moves the open tasks with an event that moved, and leaves a finished one', () => {
    const made = run([], [event('visit-1', 'Guests visiting', '2026-12-19')]).create
    const tasks = made.map((task, index) => index === 0 ? { ...task, completed: true } : task)
    const plan = run(tasks, [event('visit-1', 'Guests visiting', '2026-12-18')])
    expect(plan.move.map((item) => [item.title, item.dueDate, item.fromEvent.on])).toEqual([
      ['clean the bathroom', '2026-12-16', '2026-12-18'],
      ['set out sheets, blankets, pillows and towels', '2026-12-18', '2026-12-18'],
    ])
    expect(plan.create).toEqual([])
    expect(plan.remove).toEqual([])
  })

  it('follows a task renamed in its rule', () => {
    const made = run([], [event('visit-1', 'visit', '2026-12-19')]).create
    const renamed = withRule([guests], { ...guests, tasks: guests.tasks.map((task) => task.id === 'sheets' ? { ...task, title: 'make the guest bed' } : task) })
    expect(run(made, [event('visit-1', 'visit', '2026-12-19')], renamed).move.map((item) => item.title)).toEqual(['make the guest bed'])
  })

  it('takes the open tasks away when the event is deleted or no longer matches, and forgets them so they can come back', () => {
    const made = run([], [event('visit-1', 'Guests visiting', '2026-12-19')])
    const tasks = made.create.map((task, index) => index === 0 ? { ...task, completed: true } : task)
    const gone = run(tasks, [], [guests], made.made)
    expect(gone.remove).toEqual([tasks[1].id, tasks[2].id])
    expect(Object.keys(gone.made)).toEqual([ruleTaskKey(tasks[0].fromEvent!)])
    expect(run(tasks, [event('visit-1', 'Dentist', '2026-12-19')]).remove).toEqual([tasks[1].id, tasks[2].id])
  })

  it('leaves a task alone when its event is outside the days read', () => {
    const task = run([], [event('visit-1', 'visit', '2026-12-19')]).create[2]
    const old = { ...task, fromEvent: { ...task.fromEvent!, on: '2026-11-01' } }
    expect(run([old], []).remove).toEqual([])
  })

  it('keeps what a paused rule made and makes nothing new; a deleted rule takes its open tasks', () => {
    const made = run([], [event('visit-1', 'visit', '2026-12-19')]).create
    const paused = withPaused([guests], 'guests', true)
    expect(paused[0].paused).toBe(true)
    const kept = run(made, [], paused)
    expect(kept.remove).toEqual([])
    expect(run([], [event('visit-2', 'visit', '2026-12-18')], paused).create).toEqual([])
    expect(withPaused(paused, 'guests', false)[0]).not.toHaveProperty('paused')
    expect(run(made, [event('visit-1', 'visit', '2026-12-19')], withoutRule([guests], 'guests')).remove).toEqual(made.map((task) => task.id))
  })

  it('takes a line out of a rule with its open tasks', () => {
    const made = run([], [event('visit-1', 'visit', '2026-12-19')]).create
    const fewer = { ...guests, tasks: guests.tasks.filter((task) => task.id !== 'bathroom') }
    expect(run(made, [event('visit-1', 'visit', '2026-12-19')], [fewer]).remove).toEqual([made[1].id])
  })

  it('makes two made for one event at once, on two devices, into one', () => {
    const [first] = run([], [event('visit-1', 'visit', '2026-12-19')]).create
    const twin = { ...first, id: 'twin', taskId: 'twin' }
    expect(run([first, twin], [event('visit-1', 'visit', '2026-12-19')]).remove).toContain('twin')
  })

  it('keeps the rules in settings as JSON that reads back, and drops what it cannot read', () => {
    const rules = withRule([], { id: 'r', match: ' guests ', tasks: [{ id: 'a', title: ' groceries ', offsetDays: -400 }, { id: 'b', title: '  ', offsetDays: 0 }] })
    expect(rules).toEqual([{ id: 'r', match: 'guests', tasks: [{ id: 'a', title: 'groceries', offsetDays: -60 }] }])
    expect(calendarRules(keptRules(rules))).toEqual(rules)
    expect(keptRules([])).toBe('[]')
    expect(calendarRules('')).toEqual([])
    expect(calendarRules('not json')).toEqual([])
    expect(calendarRules('[{"match":"x"},{"id":"y","match":"x","tasks":[{"id":"t","title":"go","offsetDays":"soon"}],"paused":true}]')).toEqual([{ id: 'y', match: 'x', tasks: [{ id: 't', title: 'go', offsetDays: 0 }], paused: true }])
  })

  it('remembers what it made on the device', () => {
    const values: Record<string, string> = {}
    const storage = { getItem: (key: string) => values[key] ?? null, setItem: (key: string, value: string) => { values[key] = value } }
    saveMadeRuleTasks({ 'a|b|c': '2026-12-19' }, storage)
    expect(loadMadeRuleTasks(storage)).toEqual({ 'a|b|c': '2026-12-19' })
    expect(loadMadeRuleTasks({ getItem: () => 'nope' })).toEqual({})
  })

  it('carries the event a task was made for to the other devices with its record', () => {
    const [task] = run([], [event('visit-1', 'visit', '2026-12-19')]).create
    expect(taskMetadata([task])[0].fromEvent).toEqual(task.fromEvent)
  })
})
