/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// The bottom of the app meets Android's navigation bar: ~/.claude/patterns/android-nav-bar.md.
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')
const css = read('src/styles.css')
const darkGround = /--bg:\s*light-dark\([^,]+,\s*(#[0-9a-f]{6})\)/i.exec(css)?.[1]

it('asks to draw under the navigation bar', () => {
  expect(read('index.html')).toMatch(/name="viewport"[^>]*viewport-fit=cover/)
})

it('has the phone paint its navigation bar the dark ground', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  expect(darkGround).toBeTruthy()
  expect(manifest.theme_color).toBe(darkGround)
  expect(manifest.background_color).toBe(darkGround)
})

it('lays the tab bar on the ground in dark and pads it past the navigation bar', () => {
  const bar = /^\.tabbar \{[^}]*\}/m.exec(css)?.[0] ?? ''
  expect(bar).toMatch(/background:\s*light-dark\(var\(--surface\),\s*var\(--bg\)\)/)
  expect(bar).toContain('env(safe-area-inset-bottom)')
})

it('holds the page still at its ends, so the tab bar never drags with it', () => {
  const page = /^html, body \{[^}]*\}/m.exec(css)?.[0] ?? ''
  expect(page).toMatch(/overscroll-behavior(-y)?:\s*none/)
})

// The top of the app meets the phone's status bar. The android shell draws the app under it (Android 15 and up give
// no choice) and says how tall it is, so everything at the top edge pads itself by that.
it('keeps everything at the top edge clear of the status bar', () => {
  expect(css).toContain('--top-inset: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));')
  const lines = css.split(/\r?\n/)
  const atTop = lines.filter((line) => /(?<![-\w])top: 0;|\binset: 0;|^\.welcome \{|100dvh -/.test(line))
  expect(atTop.length).toBeGreaterThanOrEqual(8)
  for (const line of atTop) expect(line).toContain('var(--top-inset)')
  expect(css).not.toContain('env(safe-area-inset-top)')
})

// The app has its own dark ground. An extension that darkens pages (Dark Reader) flattens every card and
// the accent into one colour, so the page tells it to stay out.
it('keeps dark mode extensions from repainting the app', () => {
  expect(read('index.html')).toContain('<meta name="darkreader-lock"')
})
