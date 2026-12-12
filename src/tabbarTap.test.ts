import { expect, it } from 'vitest'
import { tabbarTap, tapFocusCss } from './tapFocus'

// Issue #49: tapping a button in the bottom tab bar flashes nothing, and the keyboard's ring stays.
// The rules live in tapFocus.ts because vitest hands a test every stylesheet as an empty string.

function rules(selector: RegExp): { selector: string; body: string }[] {
  const found: { selector: string; body: string }[] = []
  for (const match of tapFocusCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const sel = (match[1] ?? '').trim()
    if (selector.test(sel)) found.push({ selector: sel, body: (match[2] ?? '').trim() })
  }
  return found
}

it('names both kinds of tab bar button', () => {
  expect(tabbarTap).toContain('.tabbar button')
  expect(tabbarTap).toContain('.tabbar .menu summary')
})

it('turns off the tap highlight on the tab bar buttons', () => {
  const tap = rules(/\.tabbar button/).filter(({ body }) => /-webkit-tap-highlight-color:\s*transparent/.test(body))
  expect(tap.length).toBeGreaterThan(0)
  expect(tap[0]?.selector).toContain('.tabbar .menu summary')
})

it('lets the chosen tab change at once, with no fade under the finger', () => {
  const still = rules(/\.tabbar button/).filter(({ body }) => /transition:\s*none/.test(body))
  expect(still.length).toBeGreaterThan(0)
})

it('draws no ring on a tapped tab, and only on one that was not reached from the keyboard', () => {
  const ring = rules(/\.tabbar/).filter(({ body }) => /outline:\s*none/.test(body))
  expect(ring.length).toBeGreaterThan(0)
  for (const { selector } of ring) {
    for (const part of selector.split(',')) expect(part).toContain(':focus:not(:focus-visible)')
  }
})

it('never takes the ring away from a focus the keyboard made', () => {
  for (const { selector, body } of rules(/./)) {
    if (!/outline|box-shadow/.test(body)) continue
    expect(selector.replace(/:not\(:focus-visible\)/g, '')).not.toContain('focus-visible')
  }
})

it('shows no press tint, and keeps the chosen tab its tint while it is pressed', () => {
  const press = rules(/\.tabbar/).filter(({ selector }) => selector.includes(':active'))
  expect(press.length).toBeGreaterThan(0)
  for (const { selector, body } of press) {
    expect(body).toMatch(/background:\s*transparent/)
    for (const part of selector.split(',')) if (part.includes('button')) expect(part).toContain(':not(.active)')
  }
})
