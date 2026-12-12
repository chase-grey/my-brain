import { expect, it } from 'vitest'
import app from './App.tsx?raw'
import { task } from './domain/fixtures'
import { visibleStoreItems } from './domain/shopping'
import type { Task } from './domain/types'
import { heldAt, nextPlace, revealBy, revealMargin } from './scrollPlace'
import stores from './views/StoresView.tsx?raw'
import { placeKey } from './views/StoresView'

// A phone: a top bar 56px tall, a tab bar from 780 down.
const phone = { top: 56, bottom: 780 }
const item = (title: string, extra: Partial<Task> = {}) => task({ id: title, title, storeType: 'grocery', ...extra })

it('brings an added item up from under the tab bar, and leaves one already in view alone (issue #40)', () => {
  // Added at the end of the needed ones, below the fold: scrolled just far enough to clear the tab bar.
  expect(revealBy({ top: 800, bottom: 848 }, phone)).toBe(848 + revealMargin - 780)
  // Half hidden behind the tab bar is not in view either.
  expect(revealBy({ top: 760, bottom: 808 }, phone)).toBe(808 + revealMargin - 780)
  // Above the top of the window, under the sticky top bar: scrolled back up to it.
  expect(revealBy({ top: 20, bottom: 68 }, phone)).toBe(20 - revealMargin - 56)
  // Already in view: nothing moves.
  expect(revealBy({ top: 300, bottom: 348 }, phone)).toBe(0)
  // With the keyboard up the band ends at the keyboard, and the row is brought over it.
  expect(revealBy({ top: 500, bottom: 548 }, { top: 56, bottom: 420 })).toBe(548 + revealMargin - 420)
  // A row taller than the band shows its top, never pushed off it.
  expect(revealBy({ top: 200, bottom: 1400 }, phone)).toBe(200 - revealMargin - 56)
})

it('puts the page back where he was after a change jumped it, and only then', () => {
  // Scrolled down 900, the list re-sorted and the page went to the top: back to 900.
  expect(heldAt(900, 0)).toBe(900)
  // Followed a ticked row down to the bought ones: back as well.
  expect(heldAt(900, 1650)).toBe(900)
  // Still where he left it: left alone.
  expect(heldAt(900, 900)).toBeUndefined()
  expect(heldAt(900, 901)).toBeUndefined()
})

it('changes the grocery list\'s place key on a tick, an untick, a delete, a move and a sync, and not otherwise', () => {
  const list = [item('milk'), item('eggs'), item('bread', { completed: true })]
  const key = placeKey('grocery', visibleStoreItems(list, 'grocery'))
  expect(placeKey('grocery', visibleStoreItems(list, 'grocery'))).toBe(key)
  const ticked = list.map((entry) => entry.id === 'milk' ? { ...entry, completed: true } : entry)
  expect(placeKey('grocery', visibleStoreItems(ticked, 'grocery'))).not.toBe(key)
  const unticked = list.map((entry) => entry.id === 'bread' ? { ...entry, completed: false } : entry)
  expect(placeKey('grocery', visibleStoreItems(unticked, 'grocery'))).not.toBe(key)
  expect(placeKey('grocery', visibleStoreItems(list.slice(1), 'grocery'))).not.toBe(key)
  expect(placeKey('grocery', visibleStoreItems(list, 'grocery', ['egg', 'milk']))).not.toBe(key)
  expect(placeKey('grocery', visibleStoreItems([...list, item('apples')], 'grocery'))).not.toBe(key)
  expect(placeKey('online', [])).not.toBe(placeKey('grocery', []))
})

it('holds the grocery list still through its changes, and reveals what was added', () => {
  expect(stores).toMatch(/useHeldPlace\(placeKey\(activeStore, shown\)/)
  expect(stores).toContain('setAdded(item.id)')
  expect(stores).toContain('className="rows store-rows"')
})

it('gives each screen its own place: new at the top, back where it was left', () => {
  const places = new Map<string, number>()
  // Scrolled 1200 down stores, then today for the first time: today starts at the top.
  expect(nextPlace(places, { key: 'personal stores', y: 1200 }, 'personal today')).toBe(0)
  // Scrolled today to 300, a task opened from it: a task page always opens at its top.
  expect(nextPlace(places, { key: 'personal today', y: 300 }, 'personal task milk', true)).toBe(0)
  // Back from the task: today where it was.
  expect(nextPlace(places, { key: 'personal task milk', y: 500 }, 'personal today')).toBe(300)
  // And stores where it was.
  expect(nextPlace(places, { key: 'personal today', y: 300 }, 'personal stores')).toBe(1200)
  expect(app).toMatch(/useScreenPlace\(`\$\{activeDomain\} \$\{shownView\}/)
})
