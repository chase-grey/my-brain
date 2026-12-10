import { describe, expect, it } from 'vitest'
import { applyCare, completedParts, defaultPersonalHabits, dueParts, habitDone, partHere, partPlace, partWindow, readCare, toggleHabitPart, withCareEdit } from './habits'

const vitamins = defaultPersonalHabits.find((habit) => habit.id === 'vitamins')!

describe('personal care habits', () => {
  it('tracks a multivitamin daily and iron every other day', () => {
    expect(dueParts(vitamins, '2026-09-03').map((part) => part.id)).toEqual(['multivitamin', 'iron'])
    expect(dueParts(vitamins, '2026-09-04').map((part) => part.id)).toEqual(['multivitamin'])
    expect(dueParts(vitamins, '2026-09-05').map((part) => part.id)).toEqual(['multivitamin', 'iron'])
  })

  it('no longer tracks teeth whitening', () => {
    expect(defaultPersonalHabits.map((habit) => habit.id)).toEqual(['vitamins'])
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

describe('personal care, where and edited', () => {
  const [multivitamin, iron] = vitamins.parts

  it('is on today only at home', () => {
    expect(partHere(vitamins, multivitamin, 'home')).toBe(true)
    expect(partHere(vitamins, multivitamin, 'office')).toBe(false)
    expect(partHere(vitamins, iron, 'out')).toBe(false)
  })

  it('is on today anywhere once its places are cleared', () => {
    const [edited] = applyCare([vitamins], withCareEdit('', 'vitamins', 'iron', { title: 'iron', intervalDays: 2, place: [], timeWindow: 'morning' }))
    expect(partHere(edited, edited.parts[1], 'out')).toBe(true)
    expect(partHere(edited, edited.parts[0], 'out')).toBe(false)
  })

  it('takes an edit to one row and leaves the other alone', () => {
    const care = withCareEdit('', 'vitamins', 'iron', { title: 'iron pill', intervalDays: 3, place: ['home', 'office'], timeWindow: 'evening' })
    const [edited] = applyCare([vitamins], care)
    expect(edited.parts[1]).toMatchObject({ id: 'iron', title: 'iron pill', intervalDays: 3 })
    expect(partPlace(edited, edited.parts[1])).toEqual(['home', 'office'])
    expect(partWindow(edited, edited.parts[1])).toBe('evening')
    expect(edited.parts[0]).toEqual(multivitamin)
    expect(partWindow(edited, edited.parts[0])).toBe('morning')
  })

  it('hands back the same list when nothing was edited, and when the edits are already on it', () => {
    const habits = [vitamins]
    expect(applyCare(habits, '')).toBe(habits)
    const care = withCareEdit('', 'vitamins', 'iron', { title: 'iron', intervalDays: 7, place: ['home'], timeWindow: 'day' })
    const edited = applyCare(habits, care)
    expect(applyCare(edited, care)).toBe(edited)
  })

  it('keeps only an edit the form could have made', () => {
    expect(readCare('not json')).toEqual({})
    expect(readCare(JSON.stringify({
      'vitamins:iron': { title: ' ', intervalDays: 2, place: [], timeWindow: 'morning' },
      'vitamins:multivitamin': { title: 'multi', intervalDays: 0, place: [], timeWindow: 'morning' },
      'vitamins:zinc': { title: 'zinc', intervalDays: 2, place: ['home', 'moon'], timeWindow: 'morning' },
    }))).toEqual({ 'vitamins:zinc': { title: 'zinc', intervalDays: 2, place: ['home'], timeWindow: 'morning' } })
  })
})
