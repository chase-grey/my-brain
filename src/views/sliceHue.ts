import { useSyncExternalStore } from 'react'
import { hueOf, loadSliceColors, saveSliceColors, withSliceColor, type SliceColors } from '../domain/sliceColor'
import type { RatedSlice } from '../domain/sliceRating'

// One copy for the whole page, so the wheel, the header and the cards all change together.
let colors: SliceColors | undefined
const listeners = new Set<() => void>()

function snapshot(): SliceColors {
  if (!colors) colors = loadSliceColors()
  return colors
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Picks a slice's color and keeps it on the device. */
export function setSliceColor(slice: RatedSlice, color: string): void {
  colors = withSliceColor(snapshot(), slice, color)
  saveSliceColors(colors)
  for (const listener of listeners) listener()
}

/** The hue each slice wears, following a pick as soon as it is made. */
export function useSliceHue(): (slice: RatedSlice) => string {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot)
  return (slice) => hueOf(current, slice)
}
