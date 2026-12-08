import type { LifeDomain } from './types'

/** His own percent for a slice, set by hand. While one stands the slice shows it, not what was measured. */
export type SliceRating = { domain: LifeDomain; percent: number; on: string }
export type RatingReading = SliceRating & {
  /** More than RATING_STALE_DAYS old: the slice keeps the number and dims. */
  due: boolean
}

export const RATING_STALE_DAYS = 35

export function ratingOf(ratings: SliceRating[], domain: LifeDomain, today: string): RatingReading | undefined {
  const rating = ratings.find((item) => item.domain === domain)
  if (!rating) return undefined
  const stale = new Date(`${today}T00:00:00Z`)
  stale.setUTCDate(stale.getUTCDate() - RATING_STALE_DAYS)
  return { ...rating, due: rating.on <= stale.toISOString().slice(0, 10) }
}

/** One rating a slice: a new one replaces the last. */
export function withSliceRating<T extends { sliceRatings: SliceRating[] }>(state: T, domain: LifeDomain, percent: number, on: string): T {
  const kept = Math.min(100, Math.max(0, Math.round(Number.isFinite(percent) ? percent : 0)))
  return { ...state, sliceRatings: [...state.sliceRatings.filter((item) => item.domain !== domain), { domain, percent: kept, on }] }
}

export function withoutSliceRating<T extends { sliceRatings: SliceRating[] }>(state: T, domain: LifeDomain): T {
  return { ...state, sliceRatings: state.sliceRatings.filter((item) => item.domain !== domain) }
}
