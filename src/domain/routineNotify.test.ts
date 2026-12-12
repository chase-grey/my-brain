import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { setReminders, type ReminderPhone } from '../native/reminders'
import { TaskPage } from '../views/TaskPage'
import { localMoment, notifies, phoneReminders, reminderId, routineReminders, validClock } from './remind'
import { mergeRoutines, routineRecords } from './routine'
import type { Task } from './types'

// Issue #83: a repeating task can notify at a time of day of its own, only where it is done.

// A wednesday afternoon.
const now = '2026-11-25T14:30'
const early = '2026-11-25T06:00'

function routine(id: string, extra: Partial<Task> = {}): Task {
  return {
    id, taskId: id, domain: 'personal', title: 'take the multivitamin', completed: false, estimateMin: 2, originalEstimateMin: 2, priority: 3, energy: 'shallow',
    pinned: false, carries: 0, metadataComplete: true, recurrence: 'daily', repeatFrom: '2026-11-01', place: ['home'], notifyAt: '07:00', ...extra,
  }
}

const ats = (tasks: Task[], at: string, place: 'home' | 'office' | 'out' = 'home') => routineReminders(tasks, at, place).map((item) => item.at)

describe('a repeating task’s notification', () => {
  it('comes at its time of day on each due day ahead, never at the midnight it comes round', () => {
    expect(ats([routine('a')], now)).toEqual(['2026-11-26T07:00', '2026-11-27T07:00', '2026-11-28T07:00', '2026-11-29T07:00', '2026-11-30T07:00', '2026-12-01T07:00'])
    expect(ats([routine('a')], now).some((at) => at.endsWith('T00:00'))).toBe(false)
  })

  it('comes today when its time is still ahead, and not on a day already done', () => {
    expect(ats([routine('a')], early)[0]).toBe('2026-11-25T07:00')
    expect(ats([routine('a', { doneDays: ['2026-11-25', '2026-11-27'] })], early).slice(0, 2)).toEqual(['2026-11-26T07:00', '2026-11-28T07:00'])
  })

  it('comes only on the days it is due', () => {
    expect(ats([routine('a', { recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-11-25', notifyAt: '19:30' })], now)).toEqual(['2026-11-25T19:30', '2026-11-27T19:30', '2026-11-29T19:30', '2026-12-01T19:30'])
    // Mondays and fridays only: nov 27 is a friday, nov 30 a monday.
    expect(ats([routine('a', { recurrence: 'days', repeatOn: [1, 5] })], now)).toEqual(['2026-11-27T07:00', '2026-11-30T07:00'])
  })

  it('is given to the phone only while he is at one of the task’s places', () => {
    expect(ats([routine('a')], now, 'office')).toEqual([])
    expect(ats([routine('a')], now, 'out')).toEqual([])
    expect(ats([routine('a', { place: ['home', 'out'] })], now, 'out')).toHaveLength(6)
    expect(ats([routine('a', { place: ['office'] })], now, 'office')).toHaveLength(6)
    // One with no place notifies anywhere.
    expect(ats([routine('a', { place: undefined })], now, 'office')).toHaveLength(6)
  })

  it('is off without a time, and is for personal repeating tasks only', () => {
    expect(ats([routine('a', { notifyAt: undefined })], now)).toEqual([])
    expect(ats([routine('a', { notifyAt: 'morning' })], now)).toEqual([])
    expect(ats([routine('a', { domain: 'work', place: undefined })], now)).toEqual([])
    expect(ats([routine('a', { recurrence: undefined })], now)).toEqual([])
    expect(notifies(routine('a'))).toBe(true)
    for (const wrong of ['7am', '24:00', '07:60', '7:00', '', 7, undefined]) expect(validClock(wrong)).toBeUndefined()
    expect(validClock('23:59')).toBe('23:59')
  })

  it('gives each day a number of its own, and opens its task on a tap', () => {
    const found = routineReminders([routine('a')], now, 'home')
    expect(new Set(found.map((item) => item.id)).size).toBe(found.length)
    expect(found[0]).toMatchObject({ id: reminderId('a@2026-11-26'), taskId: 'a', title: 'take the multivitamin' })
  })

  it('sits with the reminders on the phone, soonest first', () => {
    const reminded: Task = { ...routine('r'), recurrence: undefined, repeatFrom: undefined, notifyAt: undefined, place: undefined, title: 'bring mittens to work', remindAt: '2026-11-26T06:30' }
    expect(phoneReminders([routine('a'), reminded], now, 'home').slice(0, 2).map(({ taskId, at }) => [taskId, at])).toEqual([['r', '2026-11-26T06:30'], ['a', '2026-11-26T07:00']])
    // Away from the task's place the reminder stays and the notifications leave.
    expect(phoneReminders([routine('a'), reminded], now, 'office').map(({ taskId }) => taskId)).toEqual(['r'])
  })

  it('leaves the phone when he leaves the place, and comes back when he returns', async () => {
    const calls: string[] = []
    let pending: number[] = []
    const phone: ReminderPhone = {
      checkPermissions: async () => ({ display: 'granted' }),
      requestPermissions: async () => ({ display: 'granted' }),
      getPending: async () => ({ notifications: pending.map((id) => ({ id })) }),
      cancel: async ({ notifications }) => { calls.push(`cancel ${notifications.length}`); pending = [] },
      schedule: async ({ notifications }) => { pending = notifications.map((item) => item.id); calls.push(...notifications.map((item) => `set ${localMoment(item.schedule.at)}`)) },
    }
    await setReminders(phone, phoneReminders([routine('a')], early, 'home'))
    expect(calls[0]).toBe('set 2026-11-25T07:00')
    expect(pending).toHaveLength(7)
    calls.length = 0
    await setReminders(phone, phoneReminders([routine('a')], early, 'office'))
    expect(calls).toEqual(['cancel 7'])
    expect(pending).toEqual([])
  })

  it('rides with the repeating task to the other devices', () => {
    const mine = routine('a', { changedAt: '2026-11-25T10:00:00Z' })
    const merged = mergeRoutines([], {}, routineRecords([mine], {}))
    expect(merged.tasks[0].notifyAt).toBe('07:00')
  })
})

describe('the repeating task form', () => {
  const page = (existingTask: Task, domain: 'personal' | 'work' = 'personal') => renderToStaticMarkup(createElement(TaskPage, {
    domain, existingTask, projects: [], onAdd: () => {}, onUpdate: () => {}, onDelete: () => {}, onDone: () => {}, onNotMine: () => {}, onCancel: () => {},
  }))

  it('has a notify switch, and the time when it is on', () => {
    const on = page(routine('a', { notifyAt: '07:30' }))
    expect(on).toMatch(/role="group" aria-label="notify"/)
    expect(on).toMatch(/aria-pressed="true"[^>]*>on</)
    expect(on).toContain('notify at')
    expect(on).toContain('type="time" value="07:30"')
  })

  it('starts off, with no time showing', () => {
    const off = page(routine('a', { notifyAt: undefined }))
    expect(off).toMatch(/aria-pressed="true"[^>]*>off</)
    expect(off).not.toContain('notify at')
  })

  it('is not on a task that does not repeat', () => {
    expect(page(routine('a', { recurrence: undefined, notifyAt: undefined }))).not.toContain('aria-label="notify"')
  })
})
