import { describe, expect, it } from 'vitest'
import { FIXER_FILES, fixerSignature, shouldReload } from './fixerReload.mjs'

describe('a fixer whose script changed', () => {
  it('is started again once the change has held still for a look', () => {
    expect(shouldReload({ loaded: 'a', last: 'a', now: 'a' })).toBe(false)
    // Just changed: it may still be being written.
    expect(shouldReload({ loaded: 'a', last: 'a', now: 'b' })).toBe(false)
    expect(shouldReload({ loaded: 'a', last: 'b', now: 'b' })).toBe(true)
    // Still moving.
    expect(shouldReload({ loaded: 'a', last: 'b', now: 'c' })).toBe(false)
    // Put back as it was: nothing to load.
    expect(shouldReload({ loaded: 'a', last: 'b', now: 'a' })).toBe(false)
  })

  it('is known by every file it is made of, a missing one too', () => {
    const stat = (file) => {
      if (file.endsWith('quarterly.mjs')) throw new Error('gone')
      return { size: 10, mtimeMs: 5.4 }
    }
    expect(fixerSignature('/app', stat)).toBe('autofix.mjs:10:5|parseAsk.mjs:10:5|quarterly.mjs:missing')
    expect(FIXER_FILES).toContain('autofix.mjs')
  })
})
