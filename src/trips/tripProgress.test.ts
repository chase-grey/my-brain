import { describe, expect, it } from 'vitest'
import { areaReading, emptyAreaFields, settleAreas, type Challenge } from '../domain/areas'
import { fakeStorage } from './fakeVault'
import { tripCacheKey } from './packingSync'
import { cachedTrips, deviceTripLogs, isTripLog, tripLogs } from './tripProgress'

const today = '2026-12-12'
const alone = { folder: '2026-12 Chicago', destination: 'Chicago', start: '2026-12-01', end: '2026-12-04' }
const away = { folder: '2026-12 Tahoe', destination: 'Tahoe', start: '2026-12-10', end: '2026-12-15', with: ['Sam', 'Alex'] }
const family = { folder: '2026-11 Ohio', destination: 'Ohio', start: '2026-11-20', end: '2026-11-23', group: true, part: 'family' as const }
const ahead = { folder: '2027-02 Tulum', destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', with: ['Sam'] }

const challenge = (id: string, area: Challenge['area'], extra: Partial<Challenge> = {}): Challenge => ({ id, area, title: id, target: 2, counts: 'logs', startOn: '2026-11-01', taps: 0, ...extra })

describe('trips on progress', () => {
  it('counts a trip that is over on its last day and one under way on today, and none still to come', () => {
    const logs = tripLogs([alone, away, ahead], today)
    expect(logs.filter((log) => log.area === 'mind').map((log) => [log.note, log.on])).toEqual([['Chicago', '2026-12-04'], ['Tahoe', today]])
    expect(logs.every(isTripLog)).toBe(true)
  })

  it('counts toward connection only when the trip was with people or a group, in the slice it names', () => {
    const logs = tripLogs([alone, away, family], today)
    expect(logs.filter((log) => log.area === 'connection').map((log) => [log.note, log.part, log.withPeople])).toEqual([
      ['Tahoe', 'friends', ['Sam', 'Alex']],
      ['Ohio', 'family', undefined],
    ])
  })

  it('moves the mind and connection challenges and the 28 day count as logs do', () => {
    const state = { ...emptyAreaFields, areaChallenges: [challenge('travel', 'mind'), challenge('see friends', 'connection', { part: 'friends' }), challenge('family time', 'connection', { part: 'family' })] }
    const logs = tripLogs([alone, away, family], today)
    const mind = areaReading('mind', state, today, { logs })
    expect(mind.challenges.length + mind.past.length).toBe(1)
    expect([...mind.challenges, ...mind.past][0].count).toBe(3)
    expect(mind.logged28).toBe(3)
    const friends = areaReading('connection', state, today, { logs }, 'friends')
    expect([...friends.challenges, ...friends.past][0].count).toBe(1)
    const familyReading = areaReading('connection', state, today, { logs }, 'family')
    expect([...familyReading.challenges, ...familyReading.past][0].count).toBe(1)
    // Without the trips nothing has moved.
    expect(areaReading('mind', state, today).logged28).toBe(0)
    expect(settleAreas(state, today, { logs }).areaChallenges.find((item) => item.id === 'travel')?.metOn).toBe(today)
    // The trips are never written into the area's own logs.
    expect(settleAreas(state, today, { logs }).areaLogs).toEqual([])
  })

  it('reads the trips this device last saw', () => {
    const storage = fakeStorage({ [tripCacheKey]: JSON.stringify({ notes: {}, overview: { trips: [{ ...away, types: [], packed: 0, total: 0 }, { nope: true }], defaults: [] } }) })
    expect(cachedTrips(storage).map((trip) => trip.folder)).toEqual(['2026-12 Tahoe'])
    expect(deviceTripLogs(today, storage).map((log) => log.area)).toEqual(['mind', 'connection'])
    expect(cachedTrips(fakeStorage())).toEqual([])
    expect(cachedTrips(fakeStorage({ [tripCacheKey]: '{' }))).toEqual([])
  })
})
