import { describe, expect, it } from 'vitest'
import { completedParts, defaultPersonalHabits, dueParts, habitDone, retiredHabitIds, toggleHabitPart } from './habits'
import type { Habit } from './types'

const vitamins: Habit = {
  id: 'vitamins', domain: 'personal', title: 'vitamins', cadence: { unit: 'day', interval: 1 }, estimateMin: 2, startedOn: '2026-09-03', countsTowardStreak: true, timeWindow: 'morning',
  parts: [{ id: 'multivitamin', title: 'multivitamin', intervalDays: 1 }, { id: 'iron', title: 'iron', intervalDays: 2 }],
}

describe('personal care habits', () => {
  it('tracks a multivitamin daily and iron every other day', () => {
    expect(dueParts(vitamins, '2026-09-03').map((part) => part.id)).toEqual(['multivitamin', 'iron'])
    expect(dueParts(vitamins, '2026-09-04').map((part) => part.id)).toEqual(['multivitamin'])
    expect(dueParts(vitamins, '2026-09-05').map((part) => part.id)).toEqual(['multivitamin', 'iron'])
  })

  it('seeds no habit: the vitamins are repeating tasks now', () => {
    expect(defaultPersonalHabits).toEqual([])
    expect(retiredHabitIds).toEqual(expect.arrayContaining(['teeth-whitening', 'vitamins']))
  })

  it('keeps compound-habit parts independent and supports correction', () => {
    let entries = toggleHabitPart([], vitamins.id, 'multivitamin', '2026-09-03')
    expect(completedParts(entries, vitamins.id, '2026-09-03')).toEqual(['multivitamin'])
    expect(habitDone(vitamins, entries, '2026-09-03')).toBe(false)

    entries = toggleHabitPart(entries, vitamins.id, 'iron', '2026-09-03')
    expect(habitDone(vitamins, entries, '2026-09-03')).toBe(true)

    entries = toggleHabitPart(entries, vitamins.id, 'iron', '2026-09-03')
    expect(habitDone(vitamins, entries, '2026-09-03')).toBe(false)
  })
})
