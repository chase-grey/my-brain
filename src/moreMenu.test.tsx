import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Workspace } from './App'
import { Menu } from './ui'
import type { DeviceAccount } from './account'

// Issue #37: every entry in the … menu has an icon, drawn the same way and in the same place.
const owner: DeviceAccount = { setupComplete: true, owner: true, name: '', workSpace: true }

afterEach(() => vi.unstubAllGlobals())

function menuItems(html: string): { label: string; inner: string }[] {
  return [...html.matchAll(/<button[^>]*role="menuitem"[^>]*>(.*?)<\/button>/g)].map((match) => ({ inner: match[1], label: match[1].replace(/<[^>]*>/g, '') }))
}

it('gives every screen under … in both spaces an icon', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const screens = {
    personal: ['tasks', 'notes', 'stores', 'trips', 'memories', 'goals', 'settings'],
    work: ['tasks', 'journal', 'progress', 'goals', 'sessions', 'settings'],
  } as const
  for (const domain of ['personal', 'work'] as const) {
    const items = menuItems(renderToStaticMarkup(<Workspace activeDomain={domain} onDomain={() => {}} account={owner} onAccount={() => {}} />))
    for (const screen of screens[domain]) {
      const entries = items.filter((item) => item.label === screen)
      expect(entries.length, `${domain} ${screen}`).toBeGreaterThan(0)
      for (const entry of entries) expect(entry.inner, `${domain} ${screen}`).toMatch(/<span class="menu-icon"><svg[^>]*><path d="[^"]+"/)
    }
  }
})

it('offers memories under … in personal only (issue #79)', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const labels = (domain: 'personal' | 'work') => menuItems(renderToStaticMarkup(<Workspace activeDomain={domain} onDomain={() => {}} account={owner} onAccount={() => {}} />)).map((item) => item.label)
  expect(labels('personal')).toContain('memories')
  expect(labels('work')).not.toContain('memories')
})

it('draws stores as a shop front, not a cart', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const stores = menuItems(renderToStaticMarkup(<Workspace activeDomain="personal" onDomain={() => {}} account={owner} onAccount={() => {}} />)).find((item) => item.label === 'stores')
  expect(stores?.inner).toContain('M10 20v-4.5h4V20')
})

it('lines up every label in a menu with icons, giving an item without one an empty slot of the same size', () => {
  const html = renderToStaticMarkup(<Menu items={[{ label: 'stores', icon: 'stores', onSelect: () => {} }, { label: 'other', onSelect: () => {} }]} />)
  expect(html).toContain('menu-list has-icons')
  const [withIcon, without] = menuItems(html)
  expect(withIcon.inner).toMatch(/^<span class="menu-icon"><svg[^>]*width="18"/)
  expect(without.inner).toBe('<span class="menu-icon"></span><span>other</span>')
})

it('leaves a menu with no icons as plain labels', () => {
  const html = renderToStaticMarkup(<Menu items={[{ label: 'rename', onSelect: () => {} }]} />)
  expect(html).not.toContain('has-icons')
  expect(menuItems(html)[0].inner).toBe('rename')
})
