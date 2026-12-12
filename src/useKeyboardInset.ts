import { useEffect } from 'react'

/**
 * Publishes the on-screen keyboard as two CSS variables.
 *
 * --keyboard: how much of the page the keyboard covers. The viewport meta opts out of layout resizing
 * (interactive-widget=resizes-visual), so a browser leaves the page its full height and the keyboard lies over it.
 * Anything that must stay reachable while typing (the chat composer, bottom sheets) lifts itself by this.
 *
 * --keyboard-shrunk: how far the page itself shrank for the keyboard. The android shell's webview resizes the page
 * whatever the meta asks (issue #50), which carried the tab bar up onto the keyboard. The tab bar drops by this, so it
 * stays at the bottom of the screen, behind the keyboard, and what reserved room for it stops doing so.
 */

/** A keyboard is never shorter than this; anything less is browser chrome coming and going. */
export const keyboardMin = 80

export interface KeyboardReading {
  /** window.innerHeight now. */
  innerHeight: number
  /** The tallest the page has been at this width with no keyboard up. */
  fullHeight: number
  /** visualViewport.height and offsetTop. */
  visualHeight: number
  offsetTop: number
  /** Whether something that brings up the keyboard has focus. */
  typing: boolean
}

export interface KeyboardInsets { keyboard: number; shrunk: number }

/** What the keyboard covers and how far the page shrank for it, in whole pixels. */
export function keyboardInsets(reading: KeyboardReading): KeyboardInsets {
  const covered = reading.innerHeight - reading.visualHeight - reading.offsetTop
  const lost = reading.fullHeight - reading.innerHeight
  return {
    keyboard: covered > keyboardMin ? Math.round(covered) : 0,
    // only while typing: a window made shorter by hand is not a keyboard, and the tab bar stays on it
    shrunk: reading.typing && lost > keyboardMin ? Math.round(lost) : 0,
  }
}

/** Keeps the tallest the page has been at each width, the height it has with no keyboard. Turning the phone starts again. */
export function fullHeights() {
  let width = -1
  let tallest = 0
  return (innerWidth: number, innerHeight: number, typing: boolean): number => {
    if (innerWidth !== width) {
      width = innerWidth
      tallest = innerHeight
    } else if (!typing) {
      tallest = innerHeight
    } else {
      tallest = Math.max(tallest, innerHeight)
    }
    return tallest
  }
}

/** Whether this element brings up the on-screen keyboard. */
export function bringsKeyboard(element: Element | null): boolean {
  if (!element) return false
  const tag = element.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') {
    const type = ((element as HTMLInputElement).type || 'text').toLowerCase()
    return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(type)
  }
  return (element as HTMLElement).isContentEditable === true
}

export function useKeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const full = fullHeights()
    const update = () => {
      const typing = bringsKeyboard(document.activeElement)
      const { keyboard, shrunk } = keyboardInsets({
        innerHeight: window.innerHeight,
        fullHeight: full(window.innerWidth, window.innerHeight, typing),
        visualHeight: viewport.height,
        offsetTop: viewport.offsetTop,
        typing,
      })
      root.style.setProperty('--keyboard', `${keyboard}px`)
      root.style.setProperty('--keyboard-shrunk', `${shrunk}px`)
    }
    // focus moves before the keyboard opens and after it closes; the resize that follows is read too
    const later = () => { setTimeout(update, 0) }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    document.addEventListener('focusin', later)
    document.addEventListener('focusout', later)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      document.removeEventListener('focusin', later)
      document.removeEventListener('focusout', later)
      root.style.removeProperty('--keyboard')
      root.style.removeProperty('--keyboard-shrunk')
    }
  }, [])
}
