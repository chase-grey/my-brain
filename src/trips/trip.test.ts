import { describe, expect, it } from 'vitest'
import { fakeVault } from './fakeVault'
import { companyOf, createTrip, defaultListNames, updateTripCompany, deleteTrip, isPackingPath, loadOverview, packingListName, parseTrip, serializeTrip, sortTrips, tripFolderName, tripFolders, tripNights } from './trip'

const defaults = {
  '30 Trips/packing/always.md': '## clothes\n- [ ] socks\n\n## documents\n- [ ] id\n',
  '30 Trips/packing/beach.md': '## clothes\n- [ ] swimsuit\n- [ ] socks ×2\n',
}

describe('trip notes', () => {
  it('names the folder by month and destination, without characters a path cannot hold', () => {
    expect(tripFolderName('Tulum', '2027-02-12')).toBe('2027-02 Tulum')
    expect(tripFolderName(' Lake: Tahoe/Reno? ', '2027-07-01')).toBe('2027-07 Lake Tahoe Reno')
  })

  it('round-trips trip.md frontmatter', () => {
    const note = serializeTrip({ destination: 'St. John: USVI', start: '2027-02-12', end: '2027-02-19', types: ['beach', 'flight'] })
    expect(note).toBe('---\ntype: trip\ndestination: "St. John: USVI"\nstart: 2027-02-12\nend: 2027-02-19\ntypes: [beach, flight]\n---\n')
    expect(parseTrip('2027-02 St. John USVI', note)).toEqual({ folder: '2027-02 St. John USVI', destination: 'St. John: USVI', start: '2027-02-12', end: '2027-02-19', types: ['beach', 'flight'] })
  })

  it('reads types written as a yaml list and falls back to the folder for the destination', () => {
    expect(parseTrip('2027-02 Tulum', '---\nstart: 2027-02-12\ntypes:\n  - beach\n  - flight\n---\n')).toMatchObject({ destination: 'Tulum', types: ['beach', 'flight'], end: '' })
  })

  it('finds trips and default lists in the vault listing', () => {
    const paths = ['30 Trips/packing/ski.md', '30 Trips/packing/always.md', '30 Trips/2027-02 Tulum/trip.md', '30 Trips/2027-02 Tulum/packing.md', '30 Trips/trip profile.md', '20 Projects/x/trip.md']
    expect(tripFolders(paths)).toEqual(['2027-02 Tulum'])
    expect(defaultListNames(paths)).toEqual(['always', 'ski'])
  })

  it('recognizes the notes packing edits may touch', () => {
    expect(isPackingPath('30 Trips/packing/ski.md')).toBe(true)
    expect(isPackingPath('30 Trips/2027-02 Tulum/packing.md')).toBe(true)
    expect(isPackingPath('30 Trips/2027-02 Tulum/trip.md')).toBe(false)
    expect(isPackingPath('70 Goals/packing.md')).toBe(false)
    expect(packingListName('30 Trips/packing/ski.md')).toBe('ski')
    expect(packingListName('30 Trips/2027-02 Tulum/packing.md')).toBe('2027-02 Tulum')
  })

  it('counts nights and sorts upcoming trips first', () => {
    expect(tripNights({ start: '2027-02-12', end: '2027-02-19' })).toBe(7)
    const trips = [{ start: '2026-08-01', end: '2026-08-05' }, { start: '2027-05-01', end: '2027-05-03' }, { start: '2027-02-12', end: '2027-02-19' }, { start: '2026-03-01', end: '2026-03-02' }]
    expect(sortTrips(trips, '2026-11-09').map((trip) => trip.start)).toEqual(['2027-02-12', '2027-05-01', '2026-08-01', '2026-03-01'])
  })
})

describe('who a trip is with', () => {
  it('round-trips the people, a group, the slice and the calendar event in trip.md', () => {
    const note = serializeTrip({ destination: 'Tahoe', start: '2027-01-10', end: '2027-01-13', types: [], eventId: 'AAMk=', with: ['Sam', 'Alex, Jr'], group: true, part: 'family' })
    expect(parseTrip('2027-01 Tahoe', note)).toEqual({ folder: '2027-01 Tahoe', destination: 'Tahoe', start: '2027-01-10', end: '2027-01-13', types: [], eventId: 'AAMk=', with: ['Sam', 'Alex Jr'], group: true, part: 'family' })
  })

  it('keeps no slice for a trip alone, and drops blank names', () => {
    expect(companyOf({ with: [' ', ''], part: 'family' })).toEqual({})
    expect(companyOf({ with: ['Sam', 'Sam'], part: 'romantic' })).toEqual({ with: ['Sam'], part: 'romantic' })
    expect(companyOf({ group: true })).toEqual({ group: true })
  })

  it('writes who it is with into trip.md and leaves the rest of the note and the packing list alone', async () => {
    const vault = fakeVault({ ...defaults })
    await createTrip(vault, { destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach'] })
    vault.notes['30 Trips/2027-02 Tulum/trip.md'] += '\nflights booked\n'
    const packing = vault.notes['30 Trips/2027-02 Tulum/packing.md']
    const saved = await updateTripCompany(vault, '2027-02 Tulum', { with: ['Sam'], part: 'romantic' })
    expect(saved).toEqual({ folder: '2027-02 Tulum', destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach'], with: ['Sam'], part: 'romantic' })
    expect(vault.notes['30 Trips/2027-02 Tulum/trip.md']).toContain('flights booked')
    expect(vault.notes['30 Trips/2027-02 Tulum/packing.md']).toBe(packing)
    const cleared = await updateTripCompany(vault, '2027-02 Tulum', {})
    expect(cleared).not.toHaveProperty('with')
    expect(vault.notes['30 Trips/2027-02 Tulum/trip.md']).not.toContain('with:')
    await expect(updateTripCompany(vault, '2027-09 Nowhere', {})).rejects.toThrow('trip not found')
  })
})

describe('creating a trip', () => {
  it('writes trip.md and a packing list stacked from always and each type', async () => {
    const vault = fakeVault({ ...defaults })
    const created = await createTrip(vault, { destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach', 'flight', 'always'] })
    expect(created.trip).toEqual({ folder: '2027-02 Tulum', destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach', 'flight'] })
    expect(created.missingTypes).toEqual(['flight'])
    expect(vault.notes['30 Trips/2027-02 Tulum/packing.md']).toBe('---\ntype: packing\n---\n\n## clothes\n- [ ] socks\n- [ ] swimsuit\n\n## documents\n- [ ] id\n')
    expect(vault.notes['30 Trips/packing/beach.md']).toBe(defaults['30 Trips/packing/beach.md'])
  })

  it('refuses bad dates and a trip that already exists', async () => {
    const vault = fakeVault({ ...defaults })
    await expect(createTrip(vault, { destination: 'Tulum', start: '2027-02-12', end: '2027-02-10' })).rejects.toThrow('end is before start')
    await expect(createTrip(vault, { destination: '  ', start: '2027-02-12', end: '2027-02-12' })).rejects.toThrow('destination is required')
    await createTrip(vault, { destination: 'Tulum', start: '2027-02-12', end: '2027-02-19' })
    await expect(createTrip(vault, { destination: 'Tulum', start: '2027-02-20', end: '2027-02-21' })).rejects.toThrow('already exists')
  })

  it('lists trips with packing counts and defaults with sizes, then deletes a trip whole', async () => {
    const vault = fakeVault({ ...defaults })
    await createTrip(vault, { destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach'] })
    vault.notes['30 Trips/2027-02 Tulum/packing.md'] = vault.notes['30 Trips/2027-02 Tulum/packing.md'].replace('[ ] socks', '[x] socks')
    const overview = await loadOverview(vault, '2026-11-09')
    expect(overview.trips).toEqual([{ folder: '2027-02 Tulum', destination: 'Tulum', start: '2027-02-12', end: '2027-02-19', types: ['beach'], packed: 1, total: 3 }])
    expect(overview.defaults).toEqual([{ name: 'always', total: 2 }, { name: 'beach', total: 2 }])
    await deleteTrip(vault, '2027-02 Tulum')
    expect(Object.keys(vault.notes).sort()).toEqual(Object.keys(defaults).sort())
  })
})
