import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Issue #80: in the android shell back goes through the app, so an open menu is closed before anything moves.

const shell = vi.hoisted(() => ({
  listener: undefined as undefined | ((event: { canGoBack: boolean }) => void),
  exitApp: vi.fn(async () => {}),
}))

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (name: string, listener: (event: { canGoBack: boolean }) => void) => {
      if (name === 'backButton') shell.listener = listener
      return { remove: async () => {} }
    }),
    exitApp: shell.exitApp,
  },
}))

import { followBackButton } from './platform'
import { closeTopmost, holdBack } from '../back'

const historyBack = vi.fn()
const replace = vi.fn()

beforeEach(() => {
  shell.listener = undefined
  shell.exitApp.mockClear()
  historyBack.mockClear()
  replace.mockClear()
  vi.stubGlobal('history', { back: historyBack })
})

afterEach(() => {
  while (closeTopmost());
  vi.unstubAllGlobals()
})

function at(hash: string) {
  vi.stubGlobal('location', { hash, replace })
}

it('closes the open more menu on back and does not go back in the app', async () => {
  await followBackButton()
  at('#tasks')
  const closeMenu = vi.fn()
  holdBack(closeMenu)
  shell.listener!({ canGoBack: true })
  expect(closeMenu).toHaveBeenCalledOnce()
  expect(historyBack).not.toHaveBeenCalled()
  expect(shell.exitApp).not.toHaveBeenCalled()
})

it('steps back a screen with nothing open, and leaves the app only from today', async () => {
  await followBackButton()
  at('#tasks')
  shell.listener!({ canGoBack: true })
  expect(historyBack).toHaveBeenCalledOnce()
  at('#settings')
  shell.listener!({ canGoBack: false })
  expect(replace).toHaveBeenCalledWith('#today')
  expect(shell.exitApp).not.toHaveBeenCalled()
  at('#today')
  shell.listener!({ canGoBack: true })
  expect(shell.exitApp).toHaveBeenCalledOnce()
})
