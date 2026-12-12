import { afterEach, describe, expect, it, vi } from 'vitest'
import { barHalves, barX, levelOf, measuresLevelOn, onSoundHeard, quietShare, settle } from './micLevel'
import { dictate, type ListenEvent, type listen } from './speech'

// Issue #51: while the app listens, the waveform's bars follow the microphone.

describe('the microphone level', () => {
  it('is nothing in silence and rises with the sound', () => {
    expect(levelOf(new Uint8Array(256).fill(128))).toBe(0)
    expect(levelOf([])).toBe(0)
    const soft = Array.from({ length: 256 }, (_, i) => (i % 2 ? 133 : 123))
    const loud = Array.from({ length: 256 }, (_, i) => (i % 2 ? 160 : 96))
    expect(levelOf(soft)).toBeGreaterThan(0)
    expect(levelOf(loud)).toBeGreaterThan(levelOf(soft))
    expect(levelOf(Array.from({ length: 256 }, (_, i) => (i % 2 ? 255 : 0)))).toBe(1)
  })

  it('rises at once and falls back slowly', () => {
    expect(settle(0.2, 0.9)).toBe(0.9)
    const after = settle(0.9, 0)
    expect(after).toBeGreaterThan(0)
    expect(after).toBeLessThan(0.9)
    expect(settle(0.9, 0.85)).toBe(0.85)
  })
})

describe('the bars', () => {
  it('are the drawn waveform at their loudest, the middle one tallest', () => {
    const loud = barHalves(1)
    expect(loud).toHaveLength(5)
    ;[2, 6, 9, 5, 2].forEach((value, index) => expect(loud[index]).toBeCloseTo(value))
    expect(barX).toEqual([4, 8, 12, 16, 20])
  })

  it('stay a waveform in quiet and grow with the level', () => {
    const quiet = barHalves(0)
    const half = barHalves(0.5)
    const loud = barHalves(1)
    quiet.forEach((value, index) => {
      expect(value).toBeGreaterThanOrEqual(1)
      expect(value).toBeLessThanOrEqual(half[index])
      expect(half[index]).toBeLessThanOrEqual(loud[index])
    })
    expect(quiet[2]).toBeCloseTo(9 * quietShare)
    expect(quiet[2]).toBeGreaterThan(quiet[0])
  })

  it('never reach past the icon, whatever level they are handed', () => {
    for (const level of [-1, 2, Number.NaN]) {
      for (const value of barHalves(level)) {
        expect(value).toBeGreaterThanOrEqual(1)
        expect(value).toBeLessThanOrEqual(9 + 1e-9)
      }
    }
  })
})

describe('where the level is measured', () => {
  const computer = { native: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', capture: true, audio: true }

  it('is measured in a browser on a computer', () => {
    expect(measuresLevelOn(computer)).toBe(true)
  })

  it('is never measured on a phone, where a second capture would stop the recognizer hearing', () => {
    expect(measuresLevelOn({ ...computer, native: true })).toBe(false)
    expect(measuresLevelOn({ ...computer, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile' })).toBe(false)
    expect(measuresLevelOn({ ...computer, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(false)
  })

  it('is not measured without a way to capture or read sound', () => {
    expect(measuresLevelOn({ ...computer, capture: false })).toBe(false)
    expect(measuresLevelOn({ ...computer, audio: false })).toBe(false)
  })
})

describe('what the recognizer hears', () => {
  afterEach(() => { vi.useRealTimers() })

  it('moves the bars as words and talking arrive, and not when a stretch ends', () => {
    vi.useFakeTimers()
    let on: (event: ListenEvent) => void = () => {}
    const hear = ((listener: (event: ListenEvent) => void) => { on = listener; return () => {} }) as typeof listen
    let heard = 0
    const off = onSoundHeard(() => { heard += 1 })
    const cancel = dictate({ text: () => {}, end: () => {} }, { hear })
    on({ kind: 'speech' })
    on({ kind: 'interim', text: 'buy' })
    on({ kind: 'final', text: 'buy milk' })
    expect(heard).toBe(3)
    on({ kind: 'end', reason: 'done' })
    expect(heard).toBe(3)
    cancel()
    off()
    on({ kind: 'interim', text: 'more' })
    expect(heard).toBe(3)
  })
})
