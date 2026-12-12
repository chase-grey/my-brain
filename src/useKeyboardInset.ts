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

/** The part of a style declaration the insets are written to. */
export interface InsetStyle { setProperty(name: string, value: string): void }

/**
 * Writes the insets only when one has changed (issue #39). The visual viewport fires on every frame of a scroll, and
 * a write to the root's style restyles the whole page, the tab bar with it, which lifted the bar for a frame on a fast
 * scroll. A scroll changes neither inset, so it writes nothing and the bar is never touched.
 */
export function insetWriter(style: InsetStyle) {
  let last: KeyboardInsets | undefined
  return (insets: KeyboardInsets): boolean => {
    if (last && last.keyboard === insets.keyboard && last.shrunk === insets.shrunk) return false
    if (!last || last.keyboard !== insets.keyboard) style.setProperty('--keyboard', `${insets.keyboard}px`)
    if (!last || last.shrunk !== insets.shrunk) style.setProperty('--keyboard-shrunk', `${insets.shrunk}px`)
    last = insets
    return true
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
    const write = insetWriter(root.style)
    const update = () => {
      const typing = bringsKeyboard(document.activeElement)
      write(keyboardInsets({
        innerHeight: window.innerHeight,
        fullHeight: full(window.innerWidth, window.innerHeight, typing),
        visualHeight: viewport.height,
        offsetTop: viewport.offsetTop,
        typing,
      }))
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
