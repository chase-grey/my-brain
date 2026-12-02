import { afterEach, describe, expect, it, vi } from 'vitest'
import { deviceLog, errorLine, keepDays, maxLines, noteDevice, onDeviceProblem, sendAfterMs, sendDeviceLog } from './deviceLog'

function memory() {
  const kept = new Map<string, string>()
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } }
}

afterEach(() => vi.useRealTimers())

describe('the device log', () => {
  it('keeps a line for each step, with its time, place and numbers', () => {
    const store = memory()
    noteDevice('voice', 'message ended', { reason: 'pause', chars: 12 }, false, store, new Date('2026-12-02T15:00:00Z'))
    expect(deviceLog(store)).toBe('2026-12-02T15:00:00.000Z voice message ended reason=pause chars=12')
  })

  it('marks a problem', () => {
    const store = memory()
    noteDevice('voice', 'recognizer error', { code: 'network' }, true, store)
    expect(deviceLog(store)).toContain(' voice ! recognizer error code=network')
  })

  it('never keeps a token, an email or what an error quoted', () => {
    const store = memory()
    noteDevice('app', 'failed', { token: 'a'.repeat(60), who: 'someone@example.com' }, false, store)
    expect(deviceLog(store)).not.toContain('aaaa')
    expect(deviceLog(store)).not.toContain('example.com')
    expect(errorLine(new SyntaxError('Unexpected token \'c\', "call the dentist" is not valid JSON'))).toBe('SyntaxError · Unexpected token …, … is not valid JSON')
  })

  it('lets old lines leave: by count and by age', () => {
    const store = memory()
    const start = new Date('2026-11-01T00:00:00Z').getTime()
    noteDevice('app', 'long ago', undefined, false, store, new Date(start))
    for (let index = 0; index < maxLines + 20; index += 1) noteDevice('app', `step ${index}`, undefined, false, store, new Date(start + keepDays * 86400000 + 60000 + index))
    const lines = deviceLog(store).split('\n')
    expect(lines).toHaveLength(maxLines)
    expect(lines[0]).toContain('step 20')
    expect(deviceLog(store)).not.toContain('long ago')
  })

  it('goes to the account as one file for the device, and only when something was added', async () => {
    const store = memory()
    const writer = { writeText: vi.fn(async () => undefined) }
    expect(await sendDeviceLog(writer, 'device-1', 'build x', store)).toBe(false)
    noteDevice('voice', 'conversation started', undefined, false, store)
    expect(await sendDeviceLog(writer, 'device-1', 'build x', store)).toBe(true)
    expect(writer.writeText).toHaveBeenCalledExactlyOnceWith('logs/device-1.txt', `build x\n${deviceLog(store)}\n`)
    expect(await sendDeviceLog(writer, 'device-1', 'build x', store)).toBe(false)
    noteDevice('voice', 'conversation ended', undefined, false, store)
    expect(await sendDeviceLog(writer, 'device-1', 'build x', store)).toBe(true)
  })

  it('keeps its lines for next time when the send fails', async () => {
    const store = memory()
    noteDevice('voice', 'conversation started', undefined, false, store)
    await expect(sendDeviceLog({ writeText: async () => { throw new Error('offline') } }, 'device-1', 'build x', store)).rejects.toThrow()
    const writer = { writeText: vi.fn(async () => undefined) }
    expect(await sendDeviceLog(writer, 'device-1', 'build x', store)).toBe(true)
  })

  it('asks to be sent once, a moment after a burst of problems', () => {
    vi.useFakeTimers()
    const store = memory()
    const send = vi.fn()
    const off = onDeviceProblem(send)
    noteDevice('voice', 'fine', undefined, false, store)
    vi.advanceTimersByTime(sendAfterMs)
    expect(send).not.toHaveBeenCalled()
    noteDevice('voice', 'recognizer error', undefined, true, store)
    noteDevice('voice', 'message ended', undefined, true, store)
    vi.advanceTimersByTime(sendAfterMs)
    expect(send).toHaveBeenCalledTimes(1)
    off()
  })
})
