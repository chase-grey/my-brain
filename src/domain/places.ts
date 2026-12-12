import type { Place, Task } from './types'
import { wifiNames, type WifiReading } from './whereabouts'

// Places of his own (issue #82), beside home, work and out: a name and the wifi that says he is there. A task can be
// given any of them as well as the three, and is on today at any one of its places. They ride to every device in
// settings.json (`places`), as JSON.

export type SavedPlace = { id: string; name: string; /** One network, or several split by commas. */ wifi: string }

/** The saved place he is at, if any, and the places there are, which go along with home, work or out. */
export type Spot = { spot?: string; known?: SavedPlace[] }

const text = (value: unknown) => typeof value === 'string' ? value : ''

/** The places as settings keep them. Anything unreadable is left out. */
export function savedPlaces(kept: string): SavedPlace[] {
  let value: unknown
  try {
    value = JSON.parse(kept || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): SavedPlace[] => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const id = text(item.id)
    return id ? [{ id, name: text(item.name), wifi: text(item.wifi) }] : []
  })
}

/** The places as settings keep them. None is `[]`, never blank, so a place deleted on one device leaves the others too. */
export function keptPlaces(places: SavedPlace[]): string {
  return JSON.stringify(places)
}

/** A place in its spot when it is there, at the end when it is new. */
export function withPlace(places: SavedPlace[], place: SavedPlace): SavedPlace[] {
  return places.some((item) => item.id === place.id) ? places.map((item) => item.id === place.id ? place : item) : [...places, place]
}

export function withoutPlace(places: SavedPlace[], id: string): SavedPlace[] {
  return places.filter((item) => item.id !== id)
}

/** The places a task can be given: the ones with a name. */
export function placeChoices(places: SavedPlace[]): { value: string; label: string }[] {
  return places.filter((item) => item.name.trim()).map((item) => ({ value: item.id, label: item.name.trim() }))
}

/** The saved place whose wifi the phone is on, by its id. Nothing off wifi, on an unknown network or with no name to read. */
export function spotFromWifi(reading: WifiReading | undefined, places: SavedPlace[]): string | undefined {
  const name = reading?.wifi ? reading.name?.trim().toLowerCase() : undefined
  if (!name) return undefined
  return places.find((item) => item.name.trim() && wifiNames(item.wifi).includes(name))?.id
}

/**
 * Whether a task can be done where he is: one with no place anywhere, one with places at any of them. `spot` is the
 * saved place he is at, when he is at one. Given the places there are, a place since deleted counts for nothing, so a
 * task left with none is anywhere again rather than nowhere.
 */
export function isHere(task: Pick<Task, 'place' | 'spots'>, place: Place, spot?: string, known?: SavedPlace[]): boolean {
  const places = task.place ?? []
  const spots = (task.spots ?? []).filter((id) => !known || known.some((item) => item.id === id))
  if (!places.length && !spots.length) return true
  return places.includes(place) || (Boolean(spot) && spots.includes(spot!))
}

/** A task's saved places that still exist, by name. */
export function spotNames(task: Pick<Task, 'spots'>, places: SavedPlace[]): string[] {
  return (task.spots ?? []).flatMap((id) => {
    const name = places.find((item) => item.id === id)?.name.trim()
    return name ? [name] : []
  })
}
