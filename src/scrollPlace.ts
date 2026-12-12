import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Where the page is scrolled to, kept through what changes under it (issue #40).
 * The phone scrolls the window itself, so these all work on `window.scrollY`; a screen with a scroller of its own (notes, chat) is left to it.
 */

/** A stretch of the window from top to bottom, in the same terms as `getBoundingClientRect`. */
export interface Band { top: number; bottom: number }

/** Room left between a revealed row and the bar it would otherwise sit against. */
export const revealMargin = 12

/** How far the page has to scroll for a row to sit in the band it can be seen in; 0 when it already does. A row taller than the band shows its top. */
export function revealBy(row: Band, view: Band, margin = revealMargin): number {
  const toTop = row.top - margin - view.top
  if (toTop < 0) return toTop
  const toBottom = row.bottom + margin - view.bottom
  if (toBottom > 0) return Math.min(toBottom, toTop)
  return 0
}

/** Where to put the page back to after a change under it, or nothing when it is still where he left it. */
export function heldAt(kept: number, now: number, tolerance = 2): number | undefined {
  return Math.abs(now - kept) > tolerance ? kept : undefined
}

/** Notes where the screen being left was, and says where the one being opened goes: back to where it was left, or the top when it is new or always opens fresh. */
export function nextPlace(places: Map<string, number>, from: { key: string; y: number }, to: string, fresh = false): number {
  places.set(from.key, from.y)
  return fresh ? 0 : places.get(to) ?? 0
}

/** The part of the window a row can be seen in: under the sticky top bar, over the tab bar and the keyboard. */
export function visibleBand(): Band {
  const viewport = window.visualViewport
  let top = 0
  let bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
  const bar = document.querySelector('.topbar')?.getBoundingClientRect()
  if (bar && bar.height) top = Math.max(top, bar.bottom)
  const tabs = document.querySelector('.tabbar')?.getBoundingClientRect()
  if (tabs && tabs.height) bottom = Math.min(bottom, tabs.top)
  return { top, bottom }
}

/** Scrolls the page just enough for a row to be seen clear of the bars and the keyboard. */
export function revealRow(row: Element): void {
  const by = revealBy(row.getBoundingClientRect(), visibleBand())
  if (by) window.scrollBy(0, by)
}

// renderToStaticMarkup (the tests) has no window and no layout.
const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Holds a list's place while what it shows changes: a tick, an untick, a delete, a move, a sync. `key` changes whenever the rows do.
 * `reveal` is the id of a row to bring into view instead, once (a row just added, or the one a duplicate pointed to).
 */
export function useHeldPlace(key: string, reveal?: string): void {
  const kept = useRef(0)
  const revealed = useRef<string>(undefined)
  const started = useRef(false)
  useEffect(() => {
    const note = () => { kept.current = window.scrollY }
    note()
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])
  useLayout(() => {
    if (!started.current) {
      started.current = true
      kept.current = window.scrollY
      return
    }
    if (!reveal) revealed.current = undefined
    if (reveal && reveal !== revealed.current) {
      const row = document.getElementById(reveal)
      if (row) {
        revealed.current = reveal
        revealRow(row)
        kept.current = window.scrollY
        return
      }
    }
    const back = heldAt(kept.current, window.scrollY)
    if (back !== undefined) window.scrollTo(0, back)
  }, [key, reveal])
}

/** Each screen keeps its own place: opening another starts it where it was left (the top the first time), and back finds the list where it was. */
export function useScreenPlace(key: string, fresh = false): void {
  const places = useRef(new Map<string, number>())
  const last = useRef({ key, y: 0 })
  useEffect(() => {
    const note = () => { last.current.y = window.scrollY }
    note()
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])
  useLayout(() => {
    if (last.current.key === key) return
    const y = nextPlace(places.current, last.current, key, fresh)
    window.scrollTo(0, y)
    last.current = { key, y: window.scrollY }
  }, [key, fresh])
}
