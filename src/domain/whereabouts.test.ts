import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { currentPlace, elsewhereHint, isGone, placeByClock, placeFromWifi, spaceFollower, spaceOnArrival, wifiNames } from './whereabouts'

const home = 'Maple House'
const work = 'Office Net, Office Guest'
const tuesdayNoon = new Date(2026, 10, 24, 12)
const saturdayNoon = new Date(2026, 10, 28, 12)

describe('where i am, from the wifi', () => {
  it('is out with no wifi', () => {
    expect(placeFromWifi({ wifi: false, allowed: true }, home, work)).toBe('out')
    expect(placeFromWifi({ wifi: false, allowed: false }, '', '')).toBe('out')
  })

  it('is home or work on a network named for it, whatever the casing', () => {
    expect(placeFromWifi({ wifi: true, name: 'maple house', allowed: true }, home, work)).toBe('home')
    expect(placeFromWifi({ wifi: true, name: 'Office Guest', allowed: true }, home, work)).toBe('office')
  })

  it('is out on any other network', () => {
    expect(placeFromWifi({ wifi: true, name: 'Cafe', allowed: true }, home, work)).toBe('out')
  })

  it('says nothing when the name cannot be read or no network is named', () => {
    expect(placeFromWifi(undefined, home, work)).toBeUndefined()
    expect(placeFromWifi({ wifi: true, allowed: false }, home, work)).toBeUndefined()
    expect(placeFromWifi({ wifi: true, name: 'Cafe', allowed: true }, '', '')).toBeUndefined()
  })

  it('falls back to the clock, and a place picked by hand comes first', () => {
    expect(placeByClock(tuesdayNoon)).toBe('office')
    expect(placeByClock(saturdayNoon)).toBe('home')
    expect(currentPlace(undefined, undefined, home, work, tuesdayNoon)).toBe('office')
    expect(currentPlace(undefined, { wifi: false, allowed: true }, home, work, tuesdayNoon)).toBe('out')
    expect(currentPlace('home', { wifi: false, allowed: true }, home, work, tuesdayNoon)).toBe('home')
  })

  it('takes several names for one place', () => {
    expect(wifiNames(' A , b,, ')).toEqual(['a', 'b'])
  })

  it('names where a task can be done when it is not here', () => {
    expect(elsewhereHint(['home'])).toBe('when you’re home')
    expect(elsewhereHint(['office'])).toBe('when you’re at work')
    expect(elsewhereHint(['out'])).toBe('when you’re out')
  })
})

describe('gone', () => {
  it('runs up to the day back', () => {
    expect(isGone('2026-12-03', '2026-11-25')).toBe(true)
    expect(isGone('2026-12-03', '2026-12-02')).toBe(true)
    expect(isGone('2026-12-03', '2026-12-03')).toBe(false)
  })

  it('is off with no day or a day that is not one', () => {
    expect(isGone(undefined, '2026-11-25')).toBe(false)
    expect(isGone('', '2026-11-25')).toBe(false)
    expect(isGone('soon', '2026-11-25')).toBe(false)
  })
})

describe('at work the phone is in the work space', () => {
  it('opens in work on the work wifi', () => {
    expect(spaceOnArrival(undefined, 'office')).toBe('work')
  })

  it('opens where it would have anywhere else', () => {
    expect(spaceOnArrival(undefined, 'home')).toBeUndefined()
    expect(spaceOnArrival(undefined, 'out')).toBeUndefined()
  })

  it('moves to work on arriving there, and back to personal on leaving', () => {
    expect(spaceOnArrival('home', 'office')).toBe('work')
    expect(spaceOnArrival('out', 'office')).toBe('work')
    expect(spaceOnArrival('office', 'out')).toBe('personal')
    expect(spaceOnArrival('office', 'home')).toBe('personal')
  })

  it('leaves a space picked by hand alone while he stays where he is', () => {
    expect(spaceOnArrival('office', 'office')).toBeUndefined()
    expect(spaceOnArrival('home', 'home')).toBeUndefined()
    expect(spaceOnArrival('home', 'out')).toBeUndefined()
  })

  it('leaves the space alone when the wifi says nothing', () => {
    expect(spaceOnArrival('office', undefined)).toBeUndefined()
    expect(spaceOnArrival(undefined, undefined)).toBeUndefined()
  })
})

describe('the space goes by the place auto shows', () => {
  const never = () => false
  const workHours = new Date(2026, 11, 11, 10)
  const evening = new Date(2026, 11, 11, 19)

  it('moves to work when the wifi is joined after the app was opened', () => {
    const follow = spaceFollower()
    expect(follow('out', never)).toBeUndefined()
    expect(follow('office', never)).toBe('work')
  })

  it('goes by the clock when the wifi says nothing, as the label does', () => {
    const unnamed = { wifi: true, allowed: false }
    const follow = spaceFollower()
    expect(follow(currentPlace(undefined, unnamed, 'home net', 'work net', workHours), never)).toBe('work')
    expect(follow(currentPlace(undefined, undefined, '', '', evening), never)).toBe('personal')
  })

  it('takes the wifi over the clock', () => {
    const atHome = { wifi: true, name: 'home net', allowed: true }
    expect(spaceFollower()(currentPlace(undefined, atHome, 'home net', 'work net', workHours), never)).toBeUndefined()
  })

  it('waits on something half-done and moves at the next reading', () => {
    const follow = spaceFollower()
    expect(follow('office', () => true)).toBeUndefined()
    expect(follow('office', never)).toBe('work')
  })

  it('moves once, then leaves a space picked by hand alone', () => {
    const follow = spaceFollower()
    expect(follow('office', never)).toBe('work')
    expect(follow('office', never)).toBeUndefined()
  })

  it('holds a message handed over from my-mail in personal until he is somewhere else', () => {
    const follow = spaceFollower(true)
    expect(follow('office', never)).toBeUndefined()
    expect(follow('office', never)).toBeUndefined()
    expect(follow('home', never)).toBe('personal')
    expect(follow('office', never)).toBe('work')
  })
})

describe('the phone reads the wifi name and never a position', () => {
  const plugin = readFileSync('android/app/src/main/java/com/chasegrey/mybrain/WifiPlugin.java', 'utf8')

  it('asks android for no location', () => {
    expect(plugin).not.toMatch(/LocationManager|FusedLocation|getLastKnownLocation|requestLocationUpdates|getScanResults|getBSSID/)
  })
})
