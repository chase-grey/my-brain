import { useEffect, useRef } from 'react'

/**
 * Android's back button, in one place (issue #80).
 *
 * Back closes the topmost thing open over the screen first (a menu, a sheet, a review, the tour, a list
 * the chat has opened over its thread), then steps back one screen, and only leaves the app from today.
 * The keyboard is closed by android itself before the app hears back, so it needs nothing here.
 *
 * Anything that opens over the screen holds back while it is open (`useBack`); the newest one held is
 * closed first. A new menu, sheet or layer does the same.
 */

type Closer = () => void

const held: Closer[] = []

/** Holds back while something is open: the next back calls `close` instead of leaving the screen. Returns the release. */
export function holdBack(close: Closer): () => void {
  const entry: Closer = () => close()
  held.push(entry)
  return () => {
    const at = held.lastIndexOf(entry)
    if (at >= 0) held.splice(at, 1)
  }
}

/** How many things are open over the screen. */
export function backHeld(): number {
  return held.length
}

/** Closes the newest thing open over the screen. False when nothing was open. */
export function closeTopmost(): boolean {
  const close = held.pop()
  if (!close) return false
  close()
  return true
}

/**
 * Holds back while `open` is truthy, closing with the latest `close`. A level that can be stepped out of
 * more than once (a folder in a folder) passes what it is on, so each step holds back again.
 */
export function useBack(open: boolean | string | undefined, close: Closer): void {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => (open ? holdBack(() => latest.current()) : undefined), [open])
}

/** Today, the screen the app opens on and the one back leaves the app from. */
export function atRoot(hash: string): boolean {
  return /^#?(today)?$/.test(hash)
}

export type BackMove = 'close' | 'back' | 'home' | 'exit'

/** What one press of back does, given what is open and where the app is. */
export function backMove({ open, hash, canGoBack }: { open: number; hash: string; canGoBack: boolean }): BackMove {
  if (open > 0) return 'close'
  if (atRoot(hash)) return 'exit'
  return canGoBack ? 'back' : 'home'
}

export type BackPage = { hash: string; back: () => void; home: () => void; exit: () => void }

/** One press of android's back button. */
export function pressBack(canGoBack: boolean, page: BackPage): BackMove {
  const move = backMove({ open: held.length, hash: page.hash, canGoBack })
  if (move === 'close') closeTopmost()
  else if (move === 'back') page.back()
  // A screen opened from a widget or a reminder has nothing behind it: back goes to today, then leaves.
  else if (move === 'home') page.home()
  else page.exit()
  return move
}
