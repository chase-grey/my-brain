import type { VaultStore } from '../companion/githubVault'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import { addDays } from '../domain/calendar'
import { cleanName, createTrip, parseTrip, readIfExists, tripFolderName, tripFolders, tripPaths, type Trip, type TripInput } from './trip'

// Trips from the calendar (issue #84). An upcoming event that names a trip is added to trips by itself, once: the event
// it came from is written on the trip, and a trip already there for the same days is never made again.

/** The words that make an event a trip. */
const tripWord = /\b(trips?|vacation|holiday|travel(?:ling|ing)?|flights?|getaway|cruise|road ?trip)\b/i

/** How far ahead the calendar is read for trips. */
export const tripsAheadDays = 90

export function isTripEvent(event: Pick<CalendarBlock, 'subject'>): boolean {
  return tripWord.test(event.subject ?? '')
}

/** Where the trip goes: what follows "to" or "in", or the title without the trip words. */
export function destinationOf(subject: string): string {
  const to = /\b(?:to|in)\s+(.+)$/i.exec(subject)
  const bare = (to ? to[1] : subject.replace(new RegExp(tripWord.source, 'gi'), ' '))
    .replace(/^[\s\-–—:·,]+|[\s\-–—:·,]+$/g, '').replace(/\s+/g, ' ').trim()
  return cleanName(bare) ? bare : subject.trim()
}

/** The days an event covers. An all-day event's end is the day after it, as the calendar keeps it. */
export function eventDays(event: Pick<CalendarBlock, 'start' | 'end' | 'isAllDay'>): { start: string; end: string } {
  const start = event.start.slice(0, 10)
  const last = event.isAllDay ? addDays(event.end.slice(0, 10), -1) : event.end.slice(0, 10)
  return { start, end: last < start ? start : last }
}

export function tripFromEvent(event: CalendarBlock): TripInput & { eventId: string } {
  return { destination: destinationOf(event.subject), ...eventDays(event), eventId: event.id }
}

const same = (a: string, b: string) => {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  return Boolean(x && y) && (x.includes(y) || y.includes(x))
}

/** Whether a trip is already there for this event: brought in from it, or the same place or start on days that meet. */
export function alreadyThere(input: TripInput & { eventId?: string }, trips: Pick<Trip, 'folder' | 'destination' | 'start' | 'end' | 'eventId'>[]): boolean {
  return trips.some((trip) => {
    if (input.eventId && trip.eventId === input.eventId) return true
    if (trip.folder === tripFolderName(input.destination, input.start)) return true
    const end = trip.end || trip.start
    const meets = Boolean(trip.start) && trip.start <= input.end && end >= input.start
    return meets && (trip.start === input.start || same(trip.destination, input.destination))
  })
}

/** The trips to add: events that name a trip, not over yet, not seen before and not already a trip. */
export function tripsToImport(events: CalendarBlock[], trips: Pick<Trip, 'folder' | 'destination' | 'start' | 'end' | 'eventId'>[], today: string, seen: readonly string[] = []): (TripInput & { eventId: string })[] {
  const added: (TripInput & { eventId: string })[] = []
  for (const event of events) {
    if (!isTripEvent(event) || seen.includes(event.id)) continue
    const input = tripFromEvent(event)
    if (input.end < today || !cleanName(input.destination)) continue
    if (alreadyThere(input, [...trips, ...added.map((item) => ({ ...item, folder: tripFolderName(item.destination, item.start) }))])) continue
    added.push(input)
  }
  return added
}

const seenKey = 'my-brain.personal.calendar-trips.v1'
const seenKept = 300

export function loadSeenTripEvents(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): string[] {
  try {
    const value = JSON.parse(storage?.getItem(seenKey) ?? '[]') as unknown
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function saveSeenTripEvents(ids: string[], storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try {
    storage?.setItem(seenKey, JSON.stringify(ids.slice(-seenKept)))
  } catch {
    // Without storage the trips already in the vault still keep an event from coming in twice.
  }
}

/**
 * Adds the calendar's upcoming trips to the vault. Every event looked at is handed back to be remembered, so a trip
 * deleted here is not brought back by the next read. The vault is only listed when there is something new to look at.
 */
export async function importCalendarTrips(vault: VaultStore, events: CalendarBlock[], today: string, seen: readonly string[] = []): Promise<{ added: Trip[]; looked: string[] }> {
  const fresh = events.filter((event) => isTripEvent(event) && !seen.includes(event.id) && eventDays(event).end >= today)
  if (!fresh.length) return { added: [], looked: [] }
  const paths = (await vault.listNotes()).map((note) => note.path)
  const trips = await Promise.all(tripFolders(paths).map(async (folder) => parseTrip(folder, await readIfExists(vault, tripPaths(folder).trip) ?? '')))
  const added: Trip[] = []
  const failed = new Set<string>()
  for (const input of tripsToImport(fresh, trips, today)) {
    try {
      added.push((await createTrip(vault, input)).trip)
    } catch (error) {
      // A folder that is already there is a trip already there; anything else is tried again at the next read.
      if (!(error instanceof Error && error.message.includes('already exists'))) failed.add(input.eventId)
    }
  }
  return { added, looked: fresh.map((event) => event.id).filter((id) => !failed.has(id)) }
}
