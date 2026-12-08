import { expect, it } from 'vitest'
import { buildLifeRing } from './lifeRing'
import { ratingOf, withSliceRating, withoutSliceRating, type SliceRating } from './sliceRating'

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
  state = withSliceRating(state, 'mind', 140, today)
  state = withSliceRating(state, 'rest', -5, today)
  expect(state.sliceRatings).toEqual([{ domain: 'mind', percent: 100, on: today }, { domain: 'rest', percent: 0, on: today }])
})

it('dims a rating more than 35 days old and keeps its number', () => {
  const old = [{ domain: 'money' as const, percent: 70, on: '2026-11-03' }]
  expect(ratingOf(old, 'money', today)!.due).toBe(true)
  expect(arc(old, 'money')).toMatchObject({ fill: 0.7, stale: true })
  expect(ratingOf([{ domain: 'money', percent: 70, on: '2026-11-04' }], 'money', today)!.due).toBe(false)
})
