import type { Place } from './types'

/** What the phone says about its wifi. `name` is missing when android will not give it (no permission, location off). */
export type WifiReading = { wifi: boolean; name?: string; allowed: boolean }

/** The wifi names typed in settings: one, or several split by commas. */
export function wifiNames(text: string): string[] {
  return text.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean)
}

/** The wifi names typed in settings as he typed them, each once, for listing one by one (issue #45). */
export function wifiList(text: string): string[] {
  const seen = new Set<string>()
  return text.split(',').map((name) => name.trim()).filter((name) => {
    const key = name.toLowerCase()
    if (!name || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The names with one more network added, kept as typed. One already there, in any case, is not added twice. */
export function withWifi(text: string, name: string): string {
  const added = name.trim()
  const list = wifiList(text)
  if (!added || added.includes(',') || list.some((item) => item.toLowerCase() === added.toLowerCase())) return list.join(', ')
  return [...list, added].join(', ')
}

/** The names with one network taken out, in any case, and the rest left as they were. */
export function withoutWifi(text: string, name: string): string {
  const gone = name.trim().toLowerCase()
  return wifiList(text).filter((item) => item.toLowerCase() !== gone).join(', ')
}

/** With no wifi to go by, weekday office hours are work and the rest is home. */
export function placeByClock(now = new Date()): Place {
  const weekday = now.getDay()
  const hour = now.getHours()
  return weekday >= 1 && weekday <= 5 && hour >= 9 && hour < 17 ? 'office' : 'home'
}

/**
 * Where the wifi says he is: on no wifi he is out, on the home or work network he is there, and on any other
 * network he is out. Undefined when the wifi says nothing: no reading (a browser), or a name that cannot be read.
 */
export function placeFromWifi(reading: WifiReading | undefined, home: string, work: string): Place | undefined {
  if (!reading) return undefined
  if (!reading.wifi) return 'out'
  const name = reading.name?.trim().toLowerCase()
  if (!name) return undefined
  if (wifiNames(home).includes(name)) return 'home'
  if (wifiNames(work).includes(name)) return 'office'
  // With neither network named yet, a network's name tells nothing.
  return wifiNames(home).length || wifiNames(work).length ? 'out' : undefined
}

/** A place picked by hand comes first, then the wifi, then the clock. */
export function currentPlace(picked: Place | undefined, reading: WifiReading | undefined, home: string, work: string, now = new Date()): Place {
  return picked ?? placeFromWifi(reading, home, work) ?? placeByClock(now)
}

/**
 * The space the phone moves to when it is opened or brought back to the front somewhere new: on the work wifi it
 * is work, and leaving the work wifi it is personal again. Undefined leaves the space alone: the wifi says nothing,
 * or he is where he was when it was last looked at, so a space picked by hand there stands.
 */
export function spaceOnArrival(was: Place | undefined, now: Place | undefined): 'personal' | 'work' | undefined {
  if (!now || was === now) return undefined
  if (now === 'office') return 'work'
  return was === 'office' ? 'personal' : undefined
}

/**
 * Keeps the space with the place `auto` shows on today, so the two never disagree. It is handed that place each time
 * the wifi is read (the app opening, coming back to the front, each minute it is open) and answers with the space to
 * move to, or nothing. A move that would land on something half-done waits and is asked again at the next reading. A
 * message handed over from my-mail holds the space it opened in until he is somewhere else.
 */
export function spaceFollower(handed = false): (now: Place, halfDone: () => boolean) => 'personal' | 'work' | undefined {
  let was: Place | undefined
  return (now, halfDone) => {
    const next = handed ? undefined : spaceOnArrival(was, now)
    if (next && halfDone()) return undefined
    handed = false
    was = now
    return next
  }
}

/** Gone runs up to the day he is back, and that day is a day at home again. */
export function isGone(backOn: string | undefined, today: string): boolean {
  return Boolean(backOn) && /^\d{4}-\d{2}-\d{2}$/.test(backOn!) && today < backOn!
}

/** What a task that cannot be done here says in place of a hint. */
export function elsewhereHint(places: Place[], spots: string[] = []): string {
  if (places.includes('home')) return 'when you’re home'
  if (places.includes('office')) return 'when you’re at work'
  if (!places.length && spots.length) return `when you’re at ${spots[0]}`
  return 'when you’re out'
}
