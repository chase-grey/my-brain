import { afterEach, expect, it, vi } from 'vitest'
import { atRoot, backHeld, backMove, closeTopmost, holdBack, pressBack } from './back'
import ui from './ui.tsx?raw'
import chat from './companion/ChatView.tsx?raw'
import review from './views/ReviewView.tsx?raw'
import tour from './views/Tour.tsx?raw'
import notes from './notes/NotesView.tsx?raw'
import main from './main.tsx?raw'

// Issue #80: back closes the topmost thing open first, then steps back one screen, and only leaves the app from today.

afterEach(() => { while (closeTopmost()); })

function page(hash: string) {
  return { hash, back: vi.fn(), home: vi.fn(), exit: vi.fn() }
}

it('closes an open more menu and does nothing else', () => {
  const closeMenu = vi.fn()
  holdBack(closeMenu)
  const on = page('#settings')
  expect(pressBack(true, on)).toBe('close')
  expect(closeMenu).toHaveBeenCalledOnce()
  expect(on.back).not.toHaveBeenCalled()
  expect(on.home).not.toHaveBeenCalled()
  expect(on.exit).not.toHaveBeenCalled()
  // The next press steps back a screen, now that nothing is open.
  expect(pressBack(true, on)).toBe('back')
  expect(on.back).toHaveBeenCalledOnce()
})

it('closes the more menu on today without leaving the app', () => {
  const closeMenu = vi.fn()
  holdBack(closeMenu)
  const on = page('#today')
  expect(pressBack(false, on)).toBe('close')
  expect(on.exit).not.toHaveBeenCalled()
  expect(pressBack(false, on)).toBe('exit')
  expect(on.exit).toHaveBeenCalledOnce()
})

it('closes the newest thing first: a menu in a sheet before the sheet', () => {
  const order: string[] = []
  holdBack(() => order.push('sheet'))
  holdBack(() => order.push('menu'))
  const on = page('#progress')
  pressBack(true, on)
  pressBack(true, on)
  expect(order).toEqual(['menu', 'sheet'])
  expect(on.back).not.toHaveBeenCalled()
})

it('lets go of what was closed some other way', () => {
  const release = holdBack(() => { throw new Error('closed twice') })
  release()
  release()
  expect(backHeld()).toBe(0)
  const on = page('#notes')
  expect(pressBack(true, on)).toBe('back')
})

it('steps back one screen, goes to today when nothing is behind, and leaves only from today', () => {
  expect(backMove({ open: 0, hash: '#tasks', canGoBack: true })).toBe('back')
  expect(backMove({ open: 0, hash: '#task/abc', canGoBack: true })).toBe('back')
  expect(backMove({ open: 0, hash: '#progress/body', canGoBack: true })).toBe('back')
  expect(backMove({ open: 0, hash: '#settings', canGoBack: false })).toBe('home')
  expect(backMove({ open: 0, hash: '#today', canGoBack: true })).toBe('exit')
  expect(backMove({ open: 0, hash: '', canGoBack: false })).toBe('exit')
  expect(backMove({ open: 1, hash: '#today', canGoBack: false })).toBe('close')
  expect(atRoot('#today')).toBe(true)
  expect(atRoot('#chat')).toBe(false)
})

it('gives every menu, sheet and layer over the screen to back', () => {
  // The menu (the more menu among them) and every sheet are drawn by ui.tsx.
  expect(ui).toMatch(/function Menu[\s\S]*?useBack\(open,/)
  expect(ui).toMatch(/function Sheet[\s\S]*?useBack\(true, onClose\)/)
  expect(ui).toMatch(/onToggle=\{\(event\) => setOpen\(event\.currentTarget\.open\)\}/)
  expect(review).toContain('useBack(true, onClose)')
  expect(tour).toContain('useBack(Boolean(step)')
  // The cards to review, past chats and the journal's days, over the chat's thread.
  expect(chat).toMatch(/useBack\(reviewing \|\| Boolean\(history\) \|\| Boolean\(journal\)/)
  // A note open, and a folder, are levels inside notes.
  expect(notes).toContain('useBack(Boolean(open)')
  expect(notes).toContain('useBack(folder !== root && folder')
  expect(main).toContain('followBackButton()')
})
