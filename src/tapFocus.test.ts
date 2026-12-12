import { expect, it } from 'vitest'
import main from './main.tsx?raw'
import { quietTaps, tapFocusCss, tapFocusId } from './tapFocus'

// Issue #57: no focus or highlight flash on a tap anywhere in the app, with the keyboard's ring kept.

function rules(): Map<string, string> {
  const found = new Map<string, string>()
  for (const match of tapFocusCss.matchAll(/([^{}]+)\{([^}]*)\}/g)) found.set((match[1] ?? '').trim(), (match[2] ?? '').trim())
  return found
}

it('clears the tap highlight for the whole page', () => {
  expect(rules().get('html')).toMatch(/-webkit-tap-highlight-color:\s*transparent/)
})

it('draws no ring for a focus that came from a tap or a click', () => {
  expect(rules().get(':focus:not(:focus-visible)')).toMatch(/outline:\s*none/)
})

it('keeps the ring for a focus reached from the keyboard', () => {
  for (const [selector, body] of rules()) {
    if (/outline/.test(body)) expect(selector.replace(/:not\(:focus-visible\)/g, '')).not.toContain('focus-visible')
    if (/outline/.test(body)) expect(selector).toContain(':not(:focus-visible)')
  }
})

it('is put on the page once, before the app is drawn', () => {
  const added: { id: string; textContent: string | null }[] = []
  const doc = {
    getElementById: (id: string) => added.find((style) => style.id === id) ?? null,
    createElement: () => ({ id: '', textContent: null as string | null }),
    head: { append: (style: never) => { added.push(style) } },
  }
  quietTaps(doc)
  quietTaps(doc)
  expect(added).toHaveLength(1)
  expect(added[0]?.id).toBe(tapFocusId)
  expect(added[0]?.textContent).toBe(tapFocusCss)

  const start = main.slice(main.indexOf('function startApp'))
  expect(start).toContain('quietTaps()')
  expect(start.indexOf('quietTaps()')).toBeLessThan(start.indexOf('createRoot('))
})
