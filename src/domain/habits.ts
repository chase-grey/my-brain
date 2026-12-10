import type { Habit, HabitEntry, HabitPart, Place, TimeWindow } from './types'

export const defaultPersonalHabits: Habit[] = [
  {
    id: 'vitamins',
    domain: 'personal',
    title: 'vitamins',
    cadence: { unit: 'day', interval: 1 },
    estimateMin: 2,
    startedOn: '2026-09-03',
    countsTowardStreak: true,
    timeWindow: 'morning',
    place: ['home'],
    parts: [
      { id: 'multivitamin', title: 'multivitamin', intervalDays: 1 },
      { id: 'iron', title: 'iron', intervalDays: 2 },
    ],
  },
]

/** Habits that were once seeded and are over. A device that still has one stored drops it on load. */
export const retiredHabitIds = ['teeth-whitening']

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
}

export function partDue(habit: Habit, part: HabitPart, date: string): boolean {
  const elapsed = dayNumber(date) - dayNumber(habit.startedOn)
  return elapsed >= 0 && elapsed % part.intervalDays === 0
}

export function dueParts(habit: Habit, date: string): HabitPart[] {
  return (habit.parts ?? []).filter((part) => partDue(habit, part, date))
}

export function completedParts(entries: HabitEntry[], habitId: string, date: string): string[] {
  return entries.findLast((entry) => entry.habitId === habitId && entry.date === date)?.completedPartIds ?? []
}

export function habitDone(habit: Habit, entries: HabitEntry[], date: string): boolean {
  const completed = new Set(completedParts(entries, habit.id, date))
  const due = dueParts(habit, date)
  return due.length > 0 && due.every((part) => completed.has(part.id))
}

export function toggleHabitPart(
  entries: HabitEntry[],
  habitId: string,
  partId: string,
  date: string,
): HabitEntry[] {
  const completed = new Set(completedParts(entries, habitId, date))
  if (completed.has(partId)) completed.delete(partId)
  else completed.add(partId)
  const entry: HabitEntry = { habitId, date, completedPartIds: [...completed] }
  return [...entries.filter((item) => item.habitId !== habitId || item.date !== date), entry]
}

/** Where a row can be done and its time of day: its own once edited, the habit's otherwise. */
export function partPlace(habit: Habit, part: HabitPart): Place[] {
  return part.place ?? habit.place ?? []
}

export function partWindow(habit: Habit, part: HabitPart): TimeWindow {
  return part.timeWindow ?? habit.timeWindow
}

/** A row with a place is on today only there. One with none is on today anywhere. */
export function partHere(habit: Habit, part: HabitPart, place: Place): boolean {
  const places = partPlace(habit, part)
  return !places.length || places.includes(place)
}

/** What he changed about one personal care row. Kept with the settings, so every device has it. */
export type CareEdit = { title: string; intervalDays: number; place: Place[]; timeWindow: TimeWindow }

const places: Place[] = ['home', 'office', 'out']
const windows: TimeWindow[] = ['morning', 'day', 'evening', 'anytime']
const careKey = (habitId: string, partId: string) => `${habitId}:${partId}`

/** The edits as kept in settings. Anything that is not an edit the form could have made is dropped. */
export function readCare(text: string): Record<string, CareEdit> {
  let stored: unknown
  try { stored = JSON.parse(text || '{}') } catch { return {} }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const edits: Record<string, CareEdit> = {}
  for (const [key, value] of Object.entries(stored as Record<string, Partial<CareEdit> | null>)) {
    if (!value || typeof value.title !== 'string' || !value.title.trim()) continue
    if (!Number.isInteger(value.intervalDays) || value.intervalDays! < 1 || value.intervalDays! > 365) continue
    if (!windows.includes(value.timeWindow as TimeWindow)) continue
    edits[key] = {
      title: value.title.trim(),
      intervalDays: value.intervalDays!,
      place: Array.isArray(value.place) ? places.filter((place) => value.place!.includes(place)) : [],
      timeWindow: value.timeWindow!,
    }
  }
  return edits
}

export function withCareEdit(text: string, habitId: string, partId: string, edit: CareEdit): string {
  return JSON.stringify({ ...readCare(text), [careKey(habitId, partId)]: edit })
}

/** The habits with his edits on them. The same list comes back when nothing differs. */
export function applyCare(habits: Habit[], text: string): Habit[] {
  const edits = readCare(text)
  const edited = habits.map((habit) => ({
    ...habit,
    parts: (habit.parts ?? []).map((part) => edits[careKey(habit.id, part.id)] ? { ...part, ...edits[careKey(habit.id, part.id)] } : part),
  }))
  return JSON.stringify(edited) === JSON.stringify(habits) ? habits : edited
}
