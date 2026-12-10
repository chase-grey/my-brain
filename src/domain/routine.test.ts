import { describe, expect, it } from 'vitest'
import { addDays, careRoutines, doneOn, dueOn, keptOf, lastDays, mergeRoutines, repeatChoice, repeatLabel, routineHere, routineRecords, ruleFor, streakLine, streakOf, withRule, withTick } from './routine'
import { isDoneToday, todayCommitments } from './personalNow'
import type { Task } from './types'

const task = (extra: Partial<Task> = {}): Task => ({
  id: 'r', taskId: 'r', domain: 'personal', title: 'stretch', completed: false, estimateMin: 5, originalEstimateMin: 5, priority: 3,
  energy: 'shallow', pinned: false, carries: 0, metadataComplete: true, recurrence: 'daily', repeatFrom: '2026-11-01', ...extra,
})
/** Done on every day from the first to the last, both counted. */
const run = (from: string, to: string) => { const days = []; for (let day = from; day <= to; day = addDays(day, 1)) days.push(day); return days }

describe('when a repeating task is due', () => {
  it('goes by its rule', () => {
    expect(dueOn(task(), '2026-12-10')).toBe(true)
    const other = task({ recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-09-03' })
    expect(['2026-09-03', '2026-09-04', '2026-09-05'].map((day) => dueOn(other, day))).toEqual([true, false, true])
    // 2026-12-07 is a monday.
    const days = task({ recurrence: 'days', repeatOn: [1, 4] })
    expect(run('2026-12-07', '2026-12-13').filter((day) => dueOn(days, day))).toEqual(['2026-12-07', '2026-12-10'])
    expect(run('2026-12-07', '2026-12-13').filter((day) => dueOn(task({ recurrence: 'weekdays-135' }), day))).toEqual(['2026-12-07', '2026-12-09', '2026-12-11'])
  })

  it('is never due before the day its rule began', () => {
    expect(dueOn(task({ repeatFrom: '2026-12-10' }), '2026-12-09')).toBe(false)
  })

  it('is on today the days it is due, and done once ticked', () => {
    const iron = task({ recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-12-09' })
    expect(todayCommitments([iron], '2026-12-10')).toEqual([])
    expect(todayCommitments([iron], '2026-12-11')).toEqual([iron])
    expect(isDoneToday(withTick(iron, '2026-12-11'), '2026-12-11')).toBe(true)
  })

  it('is on today only at its place, and anywhere with none', () => {
    expect(routineHere(task({ place: ['home'] }), 'home')).toBe(true)
    expect(routineHere(task({ place: ['home'] }), 'out')).toBe(false)
    expect(routineHere(task(), 'out')).toBe(true)
  })
})

describe('ticking', () => {
  it('keeps every day it was done, and takes one back', () => {
    let stretch = withTick(task(), '2026-12-09', 'a')
    stretch = withTick(stretch, '2026-12-10', 'b')
    expect(stretch.doneDays).toEqual(['2026-12-09', '2026-12-10'])
    expect(stretch.changedAt).toBe('b')
    stretch = withTick(stretch, '2026-12-10', 'c')
    expect(stretch.doneDays).toEqual(['2026-12-09'])
    expect(doneOn(stretch, '2026-12-10')).toBe(false)
    expect(stretch.lastCompletedDate).toBe('2026-12-09')
  })

  it('counts a day ticked before days were kept', () => {
    expect(withTick(task({ lastCompletedDate: '2026-12-09' }), '2026-12-10').doneDays).toEqual(['2026-12-09', '2026-12-10'])
  })

  it('lets days older than 400 go', () => {
    expect(withTick(task({ doneDays: ['2025-01-01', '2026-12-09'] }), '2026-12-10').doneDays).toEqual(['2026-12-09', '2026-12-10'])
  })
})

describe('the streak', () => {
  const today = '2026-12-10'

  it('counts due days done in a row, and today not yet done ends nothing', () => {
    const stretch = task({ repeatFrom: '2026-12-01', doneDays: run('2026-12-06', '2026-12-09') })
    expect(streakOf(stretch, today)).toMatchObject({ streak: 4, freezes: 0 })
    expect(streakOf(withTick(stretch, today), today).streak).toBe(5)
    expect(streakLine(stretch, today)).toBe('4 day streak')
  })

  it('counts only the days it is due', () => {
    const iron = task({ recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-12-02', doneDays: ['2026-12-02', '2026-12-04', '2026-12-06', '2026-12-08', '2026-12-10'] })
    expect(streakOf(iron, today).streak).toBe(5)
  })

  it('earns a freeze for each seven in a row, and holds no more than two', () => {
    expect(streakOf(task({ repeatFrom: '2026-12-01', doneDays: run('2026-12-01', '2026-12-07') }), '2026-12-07').freezes).toBe(1)
    expect(streakOf(task({ repeatFrom: '2026-11-01', doneDays: run('2026-11-01', '2026-11-30') }), '2026-11-30')).toMatchObject({ streak: 30, freezes: 2 })
  })

  it('spends a freeze on a missed day and keeps the streak', () => {
    const stretch = task({ repeatFrom: '2026-12-01', doneDays: [...run('2026-12-01', '2026-12-07'), '2026-12-09'] })
    const { streak, freezes, days } = streakOf(stretch, '2026-12-09')
    expect({ streak, freezes }).toEqual({ streak: 8, freezes: 0 })
    expect(days.find((item) => item.day === '2026-12-08')?.state).toBe('frozen')
  })

  it('ends on a missed day with no freeze held', () => {
    const stretch = task({ repeatFrom: '2026-12-01', doneDays: [...run('2026-12-01', '2026-12-05'), '2026-12-07'] })
    expect(streakOf(stretch, '2026-12-07').streak).toBe(1)
    expect(streakLine(stretch, '2026-12-07')).toBeUndefined()
  })

  it('says how many of the last four weeks were kept, a due day at a time', () => {
    const stretch = task({ repeatFrom: '2026-12-01', doneDays: [...run('2026-12-01', '2026-12-05'), '2026-12-07'] })
    expect(keptOf(stretch, '2026-12-08')).toEqual({ kept: 6, due: 7 })
    expect(lastDays(stretch, '2026-12-08', 9).map((item) => item.state)).toEqual(['off', 'done', 'done', 'done', 'done', 'done', 'missed', 'done', 'open'])
  })
})

describe('how often', () => {
  it('reads the way the form says it', () => {
    expect(repeatLabel(task())).toBe('every day')
    expect(repeatLabel(task({ recurrence: 'every', repeatEvery: 2 }))).toBe('every other day')
    expect(repeatLabel(task({ recurrence: 'every', repeatEvery: 7 }))).toBe('every week')
    expect(repeatLabel(task({ recurrence: 'days', repeatOn: [4, 1] }))).toBe('mon, thu')
    expect(repeatLabel(task({ recurrence: 'weekdays-135' }))).toBe('mon, wed, fri')
  })

  it('turns the form\'s choice into a rule and back', () => {
    expect(ruleFor('no', [])).toEqual({})
    expect(ruleFor('1', [])).toEqual({ recurrence: 'daily' })
    expect(ruleFor('3', [])).toEqual({ recurrence: 'every', repeatEvery: 3 })
    expect(ruleFor('days', [])).toEqual({})
    expect(ruleFor('days', [5, 1])).toEqual({ recurrence: 'days', repeatOn: [1, 5] })
    expect(repeatChoice(task({ recurrence: 'every', repeatEvery: 3 }))).toEqual({ choice: '3', on: [] })
    expect(repeatChoice(task({ recurrence: 'weekdays-135' }))).toEqual({ choice: 'days', on: [1, 3, 5] })
    expect(repeatChoice(undefined).choice).toBe('no')
  })

  it('starts a new rule today and carries the streak into it', () => {
    const stretch = task({ repeatFrom: '2026-12-01', doneDays: run('2026-12-01', '2026-12-09') })
    const changed = withRule(stretch, { recurrence: 'every', repeatEvery: 2 }, '2026-12-10')
    expect(changed).toMatchObject({ recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-12-10', streakCarry: { streak: 9, freezes: 1 } })
    expect(streakOf(changed, '2026-12-10').streak).toBe(9)
    expect(streakOf(withTick(changed, '2026-12-10'), '2026-12-10').streak).toBe(10)
  })

  it('leaves a task alone when the rule is the one it has', () => {
    const stretch = task()
    expect(withRule(stretch, { recurrence: 'daily' }, '2026-12-10')).toBe(stretch)
  })

  it('makes a new task repeat from today', () => {
    const { recurrence: _none, repeatFrom: _from, ...plain } = task()
    expect(withRule(plain, { recurrence: 'daily' }, '2026-12-10')).toMatchObject({ recurrence: 'daily', repeatFrom: '2026-12-10' })
  })
})

describe('the vitamins', () => {
  it('are two repeating tasks at home in the morning, with the days ticked on the old card', () => {
    const [multivitamin, iron] = careRoutines([
      { habitId: 'vitamins', date: '2026-12-08', completedPartIds: ['multivitamin', 'iron'] },
      { habitId: 'vitamins', date: '2026-12-09', completedPartIds: ['multivitamin'] },
      { habitId: 'teeth-whitening', date: '2026-12-09', completedPartIds: ['multivitamin'] },
    ])
    expect(multivitamin).toMatchObject({ title: 'multivitamin', recurrence: 'daily', place: ['home'], timeWindow: 'morning', doneDays: ['2026-12-08', '2026-12-09'] })
    expect(iron).toMatchObject({ title: 'iron', recurrence: 'every', repeatEvery: 2, repeatFrom: '2026-09-03', doneDays: ['2026-12-08'] })
    expect(streakOf(multivitamin, '2026-12-10').streak).toBe(2)
  })
})

describe('on every device', () => {
  const made = task({ id: 'new', taskId: 'new', title: 'floss', changedAt: '2026-12-10T08:00:00.000Z' })

  it('sends up what the account has not heard of', () => {
    const { tasks, unsent } = mergeRoutines([made], {}, [])
    expect(tasks).toEqual([made])
    expect(unsent.map((record) => record.id)).toEqual(['new'])
  })

  it('takes a repeating task made on another device', () => {
    const { tasks, unsent } = mergeRoutines([], {}, routineRecords([made], {}))
    expect(tasks).toEqual([made])
    expect(unsent).toEqual([])
  })

  it('lets the record made last stand, either way', () => {
    const ticked = withTick(made, '2026-12-10', '2026-12-10T09:00:00.000Z')
    expect(mergeRoutines([made], {}, routineRecords([ticked], {})).tasks).toEqual([ticked])
    const kept = mergeRoutines([ticked], {}, routineRecords([made], {}))
    expect(kept.tasks).toEqual([ticked])
    expect(kept.unsent.map((record) => record.id)).toEqual(['new'])
  })

  it('never brings back one that was deleted, here or there', () => {
    const gone = { new: '2026-12-10T10:00:00.000Z' }
    const there = mergeRoutines([made], {}, routineRecords([], gone))
    expect(there.tasks).toEqual([])
    expect(there.gone).toEqual(gone)
    const here = mergeRoutines([], gone, routineRecords([made], {}))
    expect(here.tasks).toEqual([])
    expect(here.unsent).toEqual([{ id: 'new', at: gone.new, deleted: true }])
  })

  it('keeps two devices\' changes to different tasks', () => {
    const other = task({ id: 'b', taskId: 'b', title: 'read', changedAt: '2026-12-10T07:00:00.000Z' })
    const { tasks, unsent } = mergeRoutines([made], {}, routineRecords([other], {}))
    expect(tasks.map((item) => item.id).sort()).toEqual(['b', 'new'])
    expect(unsent.map((record) => record.id)).toEqual(['new'])
  })

  it('leaves alone a seeded one both devices hold unchanged, and anything that is not a record', () => {
    const [multivitamin] = careRoutines()
    const mine = { ...multivitamin, doneDays: ['2026-12-09'] }
    expect(mergeRoutines([mine], {}, [...routineRecords([multivitamin], {}), { id: 'x' }, null, { id: 'y', at: 'z', task: { id: 'y', title: 'no rule', domain: 'personal' } }]).tasks).toEqual([mine])
  })

  it('leaves work and plain tasks out of it', () => {
    const { recurrence: _none, ...plain } = made
    expect(routineRecords([{ ...made, domain: 'work' }, plain], {})).toEqual([])
  })
})
