import { describe, expect, it } from 'vitest'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import { destinationOf, eventDays, importCalendarTrips, isTripEvent, loadSeenTripEvents, saveSeenTripEvents, tripsToImport } from './calendarTrips'
import { fakeStorage, fakeVault } from './fakeVault'
import { createTrip, parseTrip } from './trip'

const today = '2026-12-12'
const allDay = (id: string, subject: string, start: string, endExclusive: string): CalendarBlock => ({ id, subject, start: `${start}T00:00:00`, end: `${endExclusive}T00:00:00`, isAllDay: true })

describe('trips from the calendar', () => {
  it('knows an event that names a trip, and one that does not', () => {
    expect(isTripEvent({ subject: 'Trip to Denver' })).toBe(true)
    expect(isTripEvent({ subject: 'Hawaii vacation' })).toBe(true)
    expect(isTripEvent({ subject: 'Flight to Austin' })).toBe(true)
    expect(isTripEvent({ subject: 'Guests visiting' })).toBe(false)
    expect(isTripEvent({ subject: 'Tripod repair' })).toBe(false)
  })

  it('takes the destination from the title', () => {
    expect(destinationOf('Trip to Denver')).toBe('Denver')
    expect(destinationOf('Flight to Austin')).toBe('Austin')
    expect(destinationOf('Hawaii vacation')).toBe('Hawaii')
    expect(destinationOf('Travel: NYC')).toBe('NYC')
    expect(destinationOf('Vacation')).toBe('Vacation')
  })

  it('reads an all-day event as ending the day before the calendar says', () => {
    expect(eventDays(allDay('a', 'Trip', '2027-01-10', '2027-01-14'))).toEqual({ start: '2027-01-10', end: '2027-01-13' })
    expect(eventDays({ start: '2027-01-10T08:00:00', end: '2027-01-10T11:00:00', isAllDay: false })).toEqual({ start: '2027-01-10', end: '2027-01-10' })
  })

  it('adds upcoming and current trips only, never one already there or one seen before', () => {
    const events = [
      allDay('denver', 'Trip to Denver', '2027-01-10', '2027-01-14'),
      allDay('past', 'Trip to Reno', '2026-11-01', '2026-11-04'),
      allDay('now', 'Vacation in Rome', '2026-12-10', '2026-12-15'),
      allDay('seen', 'Trip to Boston', '2027-02-01', '2027-02-03'),
      allDay('tulum', 'Tulum vacation', '2027-03-05', '2027-03-09'),
      allDay('linked', 'Flight to Austin', '2027-04-01', '2027-04-02'),
      allDay('guests', 'Guests visiting', '2027-01-20', '2027-01-22'),
    ]
    const trips = [
      { folder: '2027-03 Tulum', destination: 'Tulum', start: '2027-03-05', end: '2027-03-08' },
      { folder: '2027-04 ATX', destination: 'ATX', start: '2027-04-01', end: '2027-04-01', eventId: 'linked' },
    ]
    expect(tripsToImport(events, trips, today, ['seen']).map((trip) => [trip.destination, trip.start, trip.end, trip.eventId])).toEqual([
      ['Denver', '2027-01-10', '2027-01-13', 'denver'],
      ['Rome', '2026-12-10', '2026-12-14', 'now'],
    ])
  })

  it('does not add one event twice when the calendar lists it twice', () => {
    const events = [allDay('a', 'Trip to Denver', '2027-01-10', '2027-01-14'), allDay('b', 'Denver trip', '2027-01-10', '2027-01-14')]
    expect(tripsToImport(events, [], today)).toHaveLength(1)
  })

  it('writes the trip into the vault with the event it came from, once', async () => {
    const vault = fakeVault()
    const events = [allDay('denver', 'Trip to Denver', '2027-01-10', '2027-01-14')]
    const first = await importCalendarTrips(vault, events, today)
    expect(first.added.map((trip) => trip.folder)).toEqual(['2027-01 Denver'])
    expect(first.looked).toEqual(['denver'])
    expect(parseTrip('2027-01 Denver', vault.notes['30 Trips/2027-01 Denver/trip.md'])).toMatchObject({ destination: 'Denver', start: '2027-01-10', end: '2027-01-13', eventId: 'denver' })
    // Not seen on this device, but the trip names its event.
    expect((await importCalendarTrips(vault, events, today)).added).toEqual([])
    // Seen here: the vault is not even read.
    vault.offline = true
    expect(await importCalendarTrips(vault, events, today, first.looked)).toEqual({ added: [], looked: [] })
  })

  it('leaves a trip made by hand for the same days alone', async () => {
    const vault = fakeVault()
    await createTrip(vault, { destination: 'Denver, CO', start: '2027-01-10', end: '2027-01-13' })
    const result = await importCalendarTrips(vault, [allDay('denver', 'Trip to Denver', '2027-01-10', '2027-01-14')], today)
    expect(result.added).toEqual([])
    expect(result.looked).toEqual(['denver'])
    expect(Object.keys(vault.notes).filter((path) => path.endsWith('trip.md'))).toHaveLength(1)
  })

  it('remembers the events it looked at on the device', () => {
    const storage = fakeStorage()
    saveSeenTripEvents(['a', 'b'], storage)
    expect(loadSeenTripEvents(storage)).toEqual(['a', 'b'])
    expect(loadSeenTripEvents(fakeStorage({ 'my-brain.personal.calendar-trips.v1': '{' }))).toEqual([])
  })
})
