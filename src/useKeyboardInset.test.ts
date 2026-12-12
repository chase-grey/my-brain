import { describe, expect, it } from 'vitest'
import hook from './useKeyboardInset.ts?raw'
import app from './App.tsx?raw'
import { bringsKeyboard, fullHeights, insetWriter, keyboardInsets } from './useKeyboardInset'

// Issue #50: the tab bar stays at the bottom of the screen, behind the keyboard, when the keyboard opens. The android
// shell's webview shrinks the page for the keyboard whatever the viewport meta asks, so the hook says how far it
// shrank (--keyboard-shrunk) and the tab bar drops by that (`.tabbar` in styles.css). vitest hands a stylesheet to a
// test as an empty string, so what is held here is the measuring.

const phone = { innerHeight: 800, fullHeight: 800, visualHeight: 800, offsetTop: 0, typing: false }

describe('the tab bar under the keyboard', () => {
  it('reads how far the page shrank when the shell resizes it for the keyboard', () => {
    expect(keyboardInsets({ ...phone, innerHeight: 480, visualHeight: 480, typing: true })).toEqual({ keyboard: 0, shrunk: 320 })
  })

  it('reads a keyboard laid over a page that kept its height, as a browser does', () => {
    expect(keyboardInsets({ ...phone, visualHeight: 480, typing: true })).toEqual({ keyboard: 320, shrunk: 0 })
  })

  it('reads nothing with no keyboard up', () => {
    expect(keyboardInsets(phone)).toEqual({ keyboard: 0, shrunk: 0 })
  })

  it('leaves a window made shorter by hand alone: the tab bar stays on screen', () => {
    expect(keyboardInsets({ ...phone, innerHeight: 480, visualHeight: 480 }).shrunk).toBe(0)
  })

  it('takes browser chrome coming and going for no keyboard', () => {
    expect(keyboardInsets({ ...phone, innerHeight: 750, visualHeight: 750, typing: true }).shrunk).toBe(0)
  })

  it('remembers the full height while the keyboard is up, and starts again when the phone turns', () => {
    const full = fullHeights()
    expect(full(400, 800, false)).toBe(800)
    expect(full(400, 800, true)).toBe(800)
    expect(full(400, 480, true)).toBe(800)
    expect(full(400, 800, true)).toBe(800)
    expect(full(400, 700, false)).toBe(700)
    expect(full(800, 400, false)).toBe(400)
  })

  it('knows what brings the keyboard up', () => {
    const el = (tagName: string, extra: object = {}) => ({ tagName, ...extra }) as unknown as Element
    expect(bringsKeyboard(el('TEXTAREA'))).toBe(true)
    expect(bringsKeyboard(el('INPUT', { type: 'text' }))).toBe(true)
    expect(bringsKeyboard(el('INPUT', { type: 'search' }))).toBe(true)
    expect(bringsKeyboard(el('INPUT', { type: 'checkbox' }))).toBe(false)
    expect(bringsKeyboard(el('DIV', { isContentEditable: true }))).toBe(true)
    expect(bringsKeyboard(el('BUTTON'))).toBe(false)
    expect(bringsKeyboard(null)).toBe(false)
  })

  it('publishes the shrink for the stylesheet, and the app runs it', () => {
    expect(hook).toContain("setProperty('--keyboard-shrunk'")
    expect(hook).toContain('insetWriter(root.style)')
    expect(app).toContain('useKeyboardInset()')
  })
})

// Issue #39: a fast scroll lifted the tab bar for a frame. The visual viewport fires on every frame of a scroll, and
// each one rewrote the root's style, restyling the page and the bar with it. A scroll now writes nothing.
describe('the tab bar while scrolling', () => {
  const recorder = () => {
    const writes: string[] = []
    return { writes, style: { setProperty: (name: string, value: string) => { writes.push(`${name}=${value}`) } } }
  }

  it('does not move the bar when the browser hides its own bar mid scroll', () => {
    const full = fullHeights()
    for (const height of [740, 760, 800, 800, 740]) {
      expect(keyboardInsets({ ...phone, innerHeight: height, visualHeight: height, fullHeight: full(400, height, false) })).toEqual({ keyboard: 0, shrunk: 0 })
    }
  })

  it('writes the insets once, and nothing more while they hold', () => {
    const { writes, style } = recorder()
    const write = insetWriter(style)
    expect(write({ keyboard: 0, shrunk: 0 })).toBe(true)
    expect(writes).toEqual(['--keyboard=0px', '--keyboard-shrunk=0px'])
    for (let frame = 0; frame < 60; frame++) expect(write({ keyboard: 0, shrunk: 0 })).toBe(false)
    expect(writes).toHaveLength(2)
  })

  it('writes only the inset that changed', () => {
    const { writes, style } = recorder()
    const write = insetWriter(style)
    write({ keyboard: 0, shrunk: 0 })
    write({ keyboard: 320, shrunk: 0 })
    expect(writes.slice(2)).toEqual(['--keyboard=320px'])
    write({ keyboard: 0, shrunk: 320 })
    expect(writes.slice(3)).toEqual(['--keyboard=0px', '--keyboard-shrunk=320px'])
    write({ keyboard: 0, shrunk: 0 })
    expect(writes.slice(5)).toEqual(['--keyboard-shrunk=0px'])
  })
})
