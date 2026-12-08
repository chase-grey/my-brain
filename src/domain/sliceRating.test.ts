import { expect, it } from 'vitest'
import { buildLifeRing } from './lifeRing'
import { mergeRatings, ratingEntries, ratingOf, withSliceRating, withoutSliceRating, type SliceRating } from './sliceRating'

const today = '2026-12-08'
const ring = (ratings: SliceRating[]) => buildLifeRing(
  [{ domain: 'body', on: '2026-12-01', value: 6 }],
  [{ domain: 'body', commitment28: 8 }],
  today, [], undefined, { ratings },
)
const arc = (ratings: SliceRating[], domain: string) => ring(ratings).find((item) => item.domain === domain)!

it('fills any slice with the percent he gave it, whatever was measured', () => {
  const body = arc([{ domain: 'body', percent: 40, on: today }], 'body')
  expect(body.fill).toBe(0.4)
  expect(body.measured).toBe(0.75)
  expect(body.focus).toBe(false)
  // A slice with nothing measured needs nothing else to fill.
  const purpose = arc([{ domain: 'purpose', percent: 85, on: today }], 'purpose')
  expect(purpose).toMatchObject({ fill: 0.85, state: 'ready' })
  expect(purpose.measured).toBeUndefined()
})

it('leaves a slice he has not rated reading as it did', () => {
  expect(arc([{ domain: 'purpose', percent: 85, on: today }], 'body')).toEqual(arc([], 'body'))
  expect(arc([], 'purpose')).toMatchObject({ state: 'dormant' })
})

it('goes back to what was measured when the rating is cleared', () => {
  const state = withoutSliceRating(withSliceRating({ sliceRatings: [] }, 'body', 40, today), 'body')
  expect(arc(state.sliceRatings, 'body').fill).toBe(0.75)
})

it('keeps one rating a slice, from 0 to 100', () => {
  let state = withSliceRating({ sliceRatings: [] as SliceRating[] }, 'mind', 60, '2026-12-01')
  state = withSliceRating(state, 'mind', 140, today, 't2')
  state = withSliceRating(state, 'rest', -5, today, 't3')
  expect(state.sliceRatings).toEqual([{ domain: 'mind', percent: 100, on: today, at: 't2' }, { domain: 'rest', percent: 0, on: today, at: 't3' }])
})

it('dims a rating more than 35 days old and keeps its number', () => {
  const old = [{ domain: 'money' as const, percent: 70, on: '2026-11-03' }]
  expect(ratingOf(old, 'money', today)!.due).toBe(true)
  expect(arc(old, 'money')).toMatchObject({ fill: 0.7, stale: true })
  expect(ratingOf([{ domain: 'money', percent: 70, on: '2026-11-04' }], 'money', today)!.due).toBe(false)
})

// One rating a slice in the account: set on one device, it is the rating on all of them.
const at = (hour: number) => `2026-12-08T${String(hour).padStart(2, '0')}:00:00.000Z`
const rate = (domain: SliceRating['domain'], percent: number, hour: number): SliceRating => ({ domain, percent, on: today, at: at(hour) })

it('takes a rating made on another device', () => {
  const { ratings, unsent } = mergeRatings([], [rate('mind', 60, 9)])
  expect(ratings).toEqual([rate('mind', 60, 9)])
  expect(unsent).toEqual([])
})

it('sends up a rating the account has not heard of, under the moment it was made', () => {
  const { ratings, unsent } = mergeRatings([rate('body', 40, 9)], [])
  expect(ratings).toEqual([rate('body', 40, 9)])
  expect(ratingEntries(unsent)).toEqual([{ entityType: 'sliceRating', entityId: 'body', op: 'set', value: rate('body', 40, 9), occurredAt: at(9) }])
})

it('keeps the rating made last for a slice, whichever device made it', () => {
  expect(mergeRatings([rate('mind', 60, 9)], [rate('mind', 80, 10)])).toEqual({ ratings: [rate('mind', 80, 10)], unsent: [] })
  expect(mergeRatings([rate('mind', 60, 11)], [rate('mind', 80, 10)])).toEqual({ ratings: [rate('mind', 60, 11)], unsent: [rate('mind', 60, 11)] })
})

it('keeps both when two devices rated different slices', () => {
  const { ratings, unsent } = mergeRatings([rate('body', 40, 9)], [rate('mind', 80, 10)])
  expect(ratings).toEqual([rate('body', 40, 9), rate('mind', 80, 10)])
  expect(unsent).toEqual([rate('body', 40, 9)])
})

it('clears a rating on every device, and a device still holding it does not bring it back', () => {
  const cleared = withoutSliceRating({ sliceRatings: [rate('mind', 60, 9)] }, 'mind', at(10)).sliceRatings
  expect(ratingOf(cleared, 'mind', today)).toBeUndefined()
  expect(arc(cleared, 'mind').rated).toBeUndefined()
  // The other device still holds the rating from 9.
  const other = mergeRatings([rate('mind', 60, 9)], cleared)
  expect(ratingOf(other.ratings, 'mind', today)).toBeUndefined()
  expect(other.unsent).toEqual([])
  // Rated again later, it stands again.
  expect(ratingOf(mergeRatings(cleared, [rate('mind', 70, 12)]).ratings, 'mind', today)!.percent).toBe(70)
})

it('drops anything in the account that is not a rating', () => {
  expect(mergeRatings([], [null, 'x', { domain: 'mind' }]).ratings).toEqual([])
})
