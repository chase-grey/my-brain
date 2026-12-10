import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ListenEvent } from './speech'

// The phone's two recognizers and its recorder, stood in for: the usual one, and the plugin for the one on the phone itself.
const phone = vi.hoisted(() => ({
  usual: vi.fn(async (): Promise<{ matches: string[] }> => ({ matches: ['from the usual one'] })),
  onDevice: true,
  listen: vi.fn(async (): Promise<{ text: string }> => ({ text: 'from the phone itself' })),
  transcribe: vi.fn(async (): Promise<{ text: string; onDevice: boolean }> => ({ text: 'what was said', onDevice: true })),
  remove: vi.fn(async () => {}),
  stopRecording: vi.fn(async () => ({ id: 'r1', ms: 42_000, path: '/files/voice/r1.wav' })),
  record: vi.fn(async () => ({ id: 'r1' })),
}))

vi.mock('@capacitor-community/speech-recognition', () => ({
  SpeechRecognition: {
    available: async () => ({ available: true }),
    requestPermissions: async () => ({ speechRecognition: 'granted' }),
    addListener: async () => ({ remove: async () => {} }),
    start: phone.usual,
    stop: async () => {},
  },
}))
vi.mock('../native/voice', () => ({
  hasVoicePlugin: () => true,
  recordingUrl: (path: string) => path,
  Voice: {
    can: async () => ({ onDevice: phone.onDevice, fromFile: true }),
    listen: phone.listen,
    stop: async () => {},
    addListener: async () => ({ remove: async () => {} }),
    record: phone.record,
    stopRecording: phone.stopRecording,
    transcribe: phone.transcribe,
    remove: phone.remove,
  },
}))

import { forgetOnDevice, listenNatively } from './nativeSpeech'
import { lengthLabel, loadRecordings, recordingKeptDays, splitOld, startRecording, stopRecording, writeDownRecordings, type Recording } from './recordings'
import { cannotHear } from './useVoice'

function hear(): Promise<ListenEvent[]> {
  return new Promise((resolve) => {
    const events: ListenEvent[] = []
    listenNatively((event) => {
      events.push(event)
      if (event.kind === 'end') resolve(events)
    }, 'en-US')
  })
}

const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) }, removeItem: (key: string) => { kept.delete(key) } })
  vi.stubGlobal('navigator', { language: 'en-US' })
  forgetOnDevice()
  phone.onDevice = true
  for (const stand of [phone.usual, phone.listen, phone.transcribe, phone.remove, phone.stopRecording, phone.record]) stand.mockClear()
  phone.usual.mockImplementation(async () => ({ matches: ['from the usual one'] }))
  phone.transcribe.mockImplementation(async () => ({ text: 'what was said', onDevice: true }))
})

describe('hearing when the usual recognizer is out of reach', () => {
  it('uses the usual recognizer while it answers', async () => {
    expect(await hear()).toEqual([{ kind: 'final', text: 'from the usual one' }, { kind: 'end', reason: 'done' }])
    expect(phone.listen).not.toHaveBeenCalled()
  })

  it('hears the stretch on the phone itself when the usual one has no connection, and the next ones without asking it again', async () => {
    phone.usual.mockImplementation(async () => { throw new Error('Network error') })
    expect(await hear()).toEqual([{ kind: 'final', text: 'from the phone itself' }, { kind: 'end', reason: 'done' }])
    await hear()
    expect(phone.usual).toHaveBeenCalledTimes(1)
    expect(phone.listen).toHaveBeenCalledTimes(2)
  })

  it('ends as it did before when the phone cannot hear by itself either', async () => {
    phone.usual.mockImplementation(async () => { throw new Error('Network error') })
    phone.onDevice = false
    expect(await hear()).toEqual([{ kind: 'end', reason: 'unavailable' }])
    phone.onDevice = true
    phone.listen.mockImplementationOnce(async () => { throw new Error('error 13') })
    expect(await hear()).toEqual([{ kind: 'end', reason: 'unavailable' }])
  })

  it('does not go to the phone itself for a stretch that only heard nothing, or was refused the microphone', async () => {
    phone.usual.mockImplementation(async () => { throw new Error('No match') })
    expect(await hear()).toEqual([{ kind: 'end', reason: 'silence' }])
    expect(phone.listen).not.toHaveBeenCalled()
  })
})

describe('recording what could not be heard', () => {
  it('records only when nothing could hear, never for quiet or a refused microphone', () => {
    expect([cannotHear('unavailable'), cannotHear('error')]).toEqual([true, true])
    expect([cannotHear('silence'), cannotHear('pause'), cannotHear('blocked'), cannotHear('stopped')]).toEqual([false, false, false, false])
  })

  it('keeps a recording for the place it was made in, and nothing of one too short to hold a word', async () => {
    expect(await startRecording()).toBe(true)
    expect(await stopRecording('chat')).toMatchObject({ id: 'r1', ms: 42_000, where: 'chat', tries: 0 })
    expect(loadRecordings()).toHaveLength(1)
    phone.stopRecording.mockResolvedValueOnce({ id: 'r2', ms: 200, path: '/files/voice/r2.wav' })
    expect(await stopRecording('chat')).toBeUndefined()
    expect(loadRecordings().map((item) => item.id)).toEqual(['r1'])
    expect(phone.remove).toHaveBeenCalledWith({ id: 'r2' })
  })

  it('hands the words to the place it was made in and deletes the sound, leaving other places alone', async () => {
    await stopRecording('notes/journal/2026/2026-12-10.md')
    const landed: string[] = []
    await writeDownRecordings('chat', (text) => landed.push(text))
    expect(landed).toEqual([])
    await writeDownRecordings('notes/journal/2026/2026-12-10.md', (text) => landed.push(text))
    expect(landed).toEqual(['what was said'])
    expect(loadRecordings()).toEqual([])
    expect(phone.remove).toHaveBeenCalledWith({ id: 'r1' })
  })

  it('keeps the recording when nothing can write it down yet, or the words have nowhere to land', async () => {
    await stopRecording('chat')
    phone.transcribe.mockImplementationOnce(async () => { throw new Error('network') })
    await writeDownRecordings('chat', () => {})
    expect(loadRecordings()[0]).toMatchObject({ id: 'r1', tries: 1 })
    await writeDownRecordings('chat', () => { throw new Error('no message box') })
    expect(loadRecordings()).toHaveLength(1)
    expect(phone.remove).not.toHaveBeenCalled()
  })

  it('deletes a recording with nothing said in it without landing anything', async () => {
    await stopRecording('chat')
    phone.transcribe.mockImplementationOnce(async () => ({ text: '', onDevice: true }))
    const landed: string[] = []
    await writeDownRecordings('chat', (text) => landed.push(text))
    expect(landed).toEqual([])
    expect(loadRecordings()).toEqual([])
  })

  it('lets a recording nothing could write down leave after two weeks', () => {
    const recording = (id: string, at: string): Recording => ({ id, at, ms: 1000, path: '', where: 'chat', tries: 3 })
    const now = '2026-12-20T12:00:00.000Z'
    const old = new Date(new Date(now).getTime() - (recordingKeptDays + 1) * 86_400_000).toISOString()
    const split = splitOld([recording('old', old), recording('new', '2026-12-19T12:00:00.000Z')], now)
    expect(split.kept.map((item) => item.id)).toEqual(['new'])
    expect(split.old.map((item) => item.id)).toEqual(['old'])
  })

  it('says a length the way a clock does', () => {
    expect([lengthLabel(42_000), lengthLabel(725_000), lengthLabel(400)]).toEqual(['0:42', '12:05', '0:00'])
  })
})
