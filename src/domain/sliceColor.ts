import { isConnectionPart } from './areas'
import type { RatedSlice } from './sliceRating'
import type { LifeDomain } from './types'

/** The life wheel's eight area hues, the one exception to the theme's colors (see "color" in AGENTS.md). */
export const wheelHue: Record<LifeDomain, string> = {
  body: '#e0564d',
  purpose: '#e39b2e',
  connection: '#d8508f',
  projects: '#4f9d5b',
  mind: '#3f7fd6',
  creativity: '#9b5de5',
  money: '#2aa08a',
  rest: '#6b7fd7',
}

/** What a slice can wear instead of its own hue: the wheel's eight, so no new color enters the app. */
export const SLICE_COLORS: { label: string; value: string }[] = [
  { label: 'red', value: wheelHue.body },
  { label: 'orange', value: wheelHue.purpose },
  { label: 'pink', value: wheelHue.connection },
  { label: 'green', value: wheelHue.projects },
  { label: 'blue', value: wheelHue.mind },
  { label: 'purple', value: wheelHue.creativity },
  { label: 'teal', value: wheelHue.money },
  { label: 'indigo', value: wheelHue.rest },
]

/** The color picked for a slice, one a slice. A slice with none wears its own hue. */
export type SliceColors = Partial<Record<RatedSlice, string>>

const palette = new Set(SLICE_COLORS.map((color) => color.value))
const isSlice = (value: string): value is RatedSlice => value in wheelHue || isConnectionPart(value)

/** The hue a slice wears: its own pick, then (for one of connection's three) connection's, then its area's. */
export function hueOf(colors: SliceColors, slice: RatedSlice): string {
  return colors[slice] ?? (isConnectionPart(slice) ? colors.connection ?? wheelHue.connection : wheelHue[slice])
}

/** Picks a slice's color. Picking what it would wear anyway, or a color not offered, keeps no pick. */
export function withSliceColor(colors: SliceColors, slice: RatedSlice, color: string): SliceColors {
  const next: SliceColors = { ...colors }
  delete next[slice]
  if (!palette.has(color) || hueOf(next, slice) === color) return next
  return { ...next, [slice]: color }
}

/** Reads what was kept, dropping anything that is not a slice and a color offered. */
export function readSliceColors(raw: string | null | undefined): SliceColors {
  try {
    const stored = JSON.parse(raw ?? '{}') as unknown
    if (!stored || typeof stored !== 'object') return {}
    return Object.fromEntries(Object.entries(stored).filter(([slice, color]) => isSlice(slice) && typeof color === 'string' && palette.has(color))) as SliceColors
  } catch {
    return {}
  }
}

const storageKey = 'my-brain.sliceColors.v1'

export function loadSliceColors(): SliceColors {
  try {
    return readSliceColors(localStorage.getItem(storageKey))
  } catch {
    return {}
  }
}

export function saveSliceColors(colors: SliceColors): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(colors))
  } catch {
    // Kept for this visit only.
  }
}
