import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { UpdateSource } from './appUpdate'

// The module keeps its state at the top level and reads the page it runs in, so each test loads it fresh
// against a page made of just what it touches.
type Listener = () => void
let windowListeners: Record<string, Listener[]>
let documentListeners: Record<string, Listener[]>
let visibility: 'visible' | 'hidden'

beforeEach(() => {
  vi.resetModules()
  windowListeners = {}
  documentListeners = {}
  visibility = 'visible'
  const stored = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  })
  vi.stubGlobal('HTMLInputElement', class {})
  vi.stubGlobal('window', {
    addEventListener: (type: string, listener: Listener) => void (windowListeners[type] ??= []).push(listener),
    location: { reload: () => {} },
  })
  vi.stubGlobal('document', {
    get visibilityState() { return visibility },
    activeElement: null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type: string, listener: Listener) => void (documentListeners[type] ??= []).push(listener),
  })
  vi.stubGlobal('setInterval', () => 0)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** A shell whose published build can be changed, and which writes down what it was asked. */
function shell() {
  const asked: string[] = []
  const state = { published: 'b1' }
  const source: UpdateSource = {
    running: 'a0',
    look: async () => {
      asked.push(`look ${state.published}`)
      return { name: state.published }
    },
    // The move never finishes here: what matters is what was asked before it.
    move: () => {
      asked.push('move')
      return new Promise<void>(() => {})
    },
  }
  return { asked, state, source }
}

const touch = () => windowListeners.pointerdown.forEach((listener) => listener())

/** Loads the update module and the notice fresh together, and draws the notice as it is at that moment. */
async function load() {
  const update = await import('./appUpdate')
  const { UpdateToast } = await import('./views/UpdateToast')
  return { ...update, notice: () => renderToStaticMarkup(createElement(UpdateToast)) }
}

// Issue #86: tapping update in the … menu shows `updating…` at once, until the update finishes or fails.
describe('updating', () => {
  it('shows updating from the tap and keeps it while the move runs', async () => {
    const { watchForUpdates, checkForUpdate, notice } = await load()
    const { asked, source } = shell()
    watchForUpdates(source)
    touch()
    await vi.waitFor(() => expect(asked).toEqual(['look b1']))
    expect(notice()).not.toContain('updating…')

    void checkForUpdate()
    const shown = notice()
    expect(shown).toContain('updating…')
    expect(shown).toContain('class="spinner"')
    await vi.waitFor(() => expect(asked).toContain('move'))
    expect(notice()).toContain('updating…')
  })

  it('takes updating down and says so when the update fails', async () => {
    const { watchForUpdates, checkForUpdate, notice } = await load()
    const { asked, source } = shell()
    source.move = () => {
      asked.push('move')
      return Promise.reject(new Error('no'))
    }
    watchForUpdates(source)
    touch()
    await vi.waitFor(() => expect(asked).toEqual(['look b1']))

    void checkForUpdate()
    expect(notice()).toContain('updating…')
    await vi.waitFor(() => expect(notice()).toContain('couldn’t update'))
    expect(notice()).not.toContain('updating…')
  })

  it('shows nothing of the kind for a check that finds nothing new', async () => {
    const { watchForUpdates, checkForUpdate, notice } = await load()
    const source: UpdateSource = { running: 'a0', look: async () => undefined, move: async () => {} }
    watchForUpdates(source)
    void checkForUpdate()
    expect(notice()).not.toContain('updating…')
    await vi.waitFor(() => expect(notice()).toContain('you’re on the latest version'))
  })
})

describe('several builds published before the move', () => {
  it('asks again from the button, so one restart lands on the newest', async () => {
    const { watchForUpdates, checkForUpdate } = await import('./appUpdate')
    const { asked, state, source } = shell()
    watchForUpdates(source)
    touch()
    await vi.waitFor(() => expect(asked).toEqual(['look b1']))

    state.published = 'b2'
    void checkForUpdate()
    await vi.waitFor(() => expect(asked).toEqual(['look b1', 'look b2', 'move']))
  })

  it('asks again before moving on its own, once the answer it has is not fresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { watchForUpdates } = await import('./appUpdate')
    const { asked, state, source } = shell()
    watchForUpdates(source)
    touch()
    await vi.waitFor(() => expect(asked).toEqual(['look b1']))

    state.published = 'b2'
    vi.setSystemTime(Date.now() + 10 * 60_000)
    visibility = 'hidden'
    documentListeners.visibilitychange.forEach((listener) => listener())
    await vi.waitFor(() => expect(asked).toEqual(['look b1', 'look b2', 'move']))
  })

  it('does not move on its own when the app is touched while it asks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { watchForUpdates } = await import('./appUpdate')
    const { asked, source } = shell()
    let answer: (() => void) | undefined
    const look = source.look
    watchForUpdates(source)
    touch()
    await vi.waitFor(() => expect(asked).toEqual(['look b1']))

    // Left alone long enough to be quiet, then touched while the second look is still out.
    source.look = async () => {
      await new Promise<void>((resolve) => { answer = resolve })
      return look()
    }
    vi.setSystemTime(Date.now() + 10 * 60_000)
    visibility = 'hidden'
    documentListeners.visibilitychange.forEach((listener) => listener())
    await vi.waitFor(() => expect(answer).toBeDefined())
    visibility = 'visible'
    touch()
    answer?.()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(asked).not.toContain('move')
  })
})
