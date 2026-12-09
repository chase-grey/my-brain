import type { ConnectionPart } from './areas'
import type { LifeDomain } from './types'

/** What a rating is for: one of the eight areas, or one of connection's three slices. */
export type RatedSlice = LifeDomain | ConnectionPart

/** His own percent for a slice, set by hand. While one stands the slice shows it, not what was measured. */
export type SliceRating = {
  domain: RatedSlice
  percent: number
  on: string
  /** The moment it was set or cleared. The newest stands on every device. */
  at?: string
  /** He took the rating off. The record stays so the other devices hear it. */
  cleared?: true
}
export type RatingReading = SliceRating & {
  /** More than RATING_STALE_DAYS old: the slice keeps the number and dims. */
  due: boolean
}

export const RATING_STALE_DAYS = 35

export function ratingOf(ratings: SliceRating[], domain: RatedSlice, today: string): RatingReading | undefined {
  const rating = ratings.find((item) => item.domain === domain && !item.cleared)
  if (!rating) return undefined
  const stale = new Date(`${today}T00:00:00Z`)
  stale.setUTCDate(stale.getUTCDate() - RATING_STALE_DAYS)
  return { ...rating, due: rating.on <= stale.toISOString().slice(0, 10) }
}

/** One rating a slice: a new one replaces the last. */
export function withSliceRating<T extends { sliceRatings: SliceRating[] }>(state: T, domain: RatedSlice, percent: number, on: string, at = new Date().toISOString()): T {
  const kept = Math.min(100, Math.max(0, Math.round(Number.isFinite(percent) ? percent : 0)))
  return { ...state, sliceRatings: [...state.sliceRatings.filter((item) => item.domain !== domain), { domain, percent: kept, on, at }] }
}

/** Clearing is written down, not forgotten: a device that still held the old rating would otherwise bring it back. */
export function withoutSliceRating<T extends { sliceRatings: SliceRating[] }>(state: T, domain: RatedSlice, at = new Date().toISOString()): T {
  const held = state.sliceRatings.find((item) => item.domain === domain)
  if (!held || held.cleared) return state
  return { ...state, sliceRatings: [...state.sliceRatings.filter((item) => item !== held), { domain, percent: held.percent, on: held.on, at, cleared: true }] }
}

function isRating(value: unknown): value is SliceRating {
  const item = value as SliceRating
  return !!item && typeof item === 'object' && typeof item.domain === 'string' && typeof item.percent === 'number' && typeof item.on === 'string'
}

/**
 * This device's ratings with the account's folded in. Each slice keeps whichever record was made last, on any device,
 * so two devices that rated different slices both keep theirs. `unsent` is what this device holds that the account
 * does not: it goes up, and nothing is ever dropped for having failed to send.
 */
export function mergeRatings(local: SliceRating[], remote: unknown[]): { ratings: SliceRating[]; unsent: SliceRating[] } {
  const account = new Map(remote.filter(isRating).map((item) => [item.domain, item]))
  const ratings = new Map(account)
  const unsent: SliceRating[] = []
  for (const mine of local) {
    const theirs = account.get(mine.domain)
    if (theirs && (theirs.at ?? '') >= (mine.at ?? '')) continue
    ratings.set(mine.domain, mine)
    unsent.push(mine)
  }
  return { ratings: [...ratings.values()].sort((a, b) => a.domain.localeCompare(b.domain)), unsent }
}

/** What to write to the account's log for these ratings, under the moment each was made. */
export function ratingEntries(ratings: SliceRating[]): { entityType: 'sliceRating'; entityId: string; op: 'set'; value: SliceRating; occurredAt?: string }[] {
  return ratings.map((rating) => ({ entityType: 'sliceRating' as const, entityId: rating.domain, op: 'set' as const, value: rating, ...(rating.at ? { occurredAt: rating.at } : {}) }))
}
