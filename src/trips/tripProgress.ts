import type { AreaLog } from '../domain/areas'
import { tripCacheKey } from './packingSync'
import type { Trip } from './trip'

// Trips on progress (issue #84). A trip that has begun, under way or over, counts in mind as a log does; one with
// people named or marked a group counts in connection too, in the slice it names. They are worked out from the trips
// each time and never stored with the logs, so a trip changed or deleted counts as it now is.

type TripLike = Pick<Trip, 'folder' | 'destination' | 'start' | 'end'> & Partial<Pick<Trip, 'with' | 'group' | 'part'>>

export const tripLogPrefix = 'trip:'
export const isTripLog = (log: Pick<AreaLog, 'id'>): boolean => log.id.startsWith(tripLogPrefix)

/** The logs the trips make. One under way counts on today; one that is over, on its last day. */
export function tripLogs(trips: TripLike[], today: string): AreaLog[] {
  return trips.flatMap((trip) => {
    if (!trip.start || trip.start > today) return []
    const last = trip.end || trip.start
    const on = last < today ? last : today
    const people = trip.with?.length ? { withPeople: trip.with } : {}
    const mind: AreaLog = { id: `${tripLogPrefix}${trip.folder}`, area: 'mind', on, note: trip.destination, ...people }
    if (!trip.with?.length && !trip.group) return [mind]
    return [mind, { id: `${tripLogPrefix}${trip.folder}:connection`, area: 'connection', part: trip.part ?? 'friends', on, note: trip.destination, ...people }]
  })
}

/** The trips as this device last read them from the vault. */
export function cachedTrips(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): TripLike[] {
  try {
    const stored = JSON.parse(storage?.getItem(tripCacheKey) ?? '{}') as { overview?: { trips?: unknown } }
    const trips = stored.overview?.trips
    return Array.isArray(trips) ? trips.filter((trip): trip is TripLike => Boolean(trip) && typeof trip === 'object' && typeof (trip as TripLike).folder === 'string' && typeof (trip as TripLike).start === 'string') : []
  } catch {
    return []
  }
}

/** What the trips on this device count for today. */
export function deviceTripLogs(today: string, storage?: Pick<Storage, 'getItem'>): AreaLog[] {
  return tripLogs(storage ? cachedTrips(storage) : cachedTrips(), today)
}
