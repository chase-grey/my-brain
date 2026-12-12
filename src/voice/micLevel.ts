// How loud the microphone is while the app listens, so the waveform button moves with the sound (issue #51).
// A browser on a computer measures the microphone itself. A phone does not: its recognizer needs the microphone to
// itself, and a second capture stops it hearing, so there the bars move with what the recognizer says it heard.
import { errorLine, noteDevice } from '../deviceLog'
import { isNativeApp } from '../native/platform'

/** 0 (quiet) to 1 (loud) from one frame of an analyser's time-domain bytes, which sit at 128 in silence. */
export function levelOf(samples: ArrayLike<number>): number {
  if (!samples.length) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i += 1) {
    const value = (samples[i] - 128) / 128
    sum += value * value
  }
  // Talking at the usual distance is a root mean square of about 0.05 to 0.25, so it is drawn well up the bars.
  return Math.min(1, Math.sqrt(sum / samples.length) * 4)
}

/** Rises at once with a louder sound and falls back slowly, so the bars do not flicker. */
export function settle(previous: number, next: number, fall = 0.85): number {
  return next >= previous ? next : Math.max(next, previous * fall)
}

/** The x of each bar on the icon's 24 grid, and its half height at its loudest: the drawn waveform's own shape. */
export const barX = [4, 8, 12, 16, 20] as const
const tallest = [2, 6, 9, 5, 2] as const
/** How much of its height a bar keeps in quiet, so it still reads as a waveform. */
export const quietShare = 0.3

/** Each bar's half height, about the middle of the icon, for a level from 0 to 1. */
export function barHalves(level: number): number[] {
  const loud = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))
  return tallest.map((most) => Math.max(1, most * (quietShare + (1 - quietShare) * loud)))
}

/** Whether this device can measure the microphone while its recognizer listens. */
export function measuresLevelOn(device: { native: boolean; userAgent: string; capture: boolean; audio: boolean }): boolean {
  if (device.native) return false
  if (/android|iphone|ipad|ipod/i.test(device.userAgent)) return false
  return device.capture && device.audio
}

type AudioContextClass = typeof AudioContext

function audioContextClass(): AudioContextClass | undefined {
  if (typeof window === 'undefined') return undefined
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: AudioContextClass }).webkitAudioContext
}

export function canMeasureLevel(): boolean {
  if (typeof navigator === 'undefined') return false
  return measuresLevelOn({
    native: isNativeApp(),
    userAgent: navigator.userAgent ?? '',
    capture: typeof navigator.mediaDevices?.getUserMedia === 'function',
    audio: audioContextClass() !== undefined,
  })
}

/**
 * Opens the microphone to measure it. `level` reads it now (0 until it is open, and 0 if it could not be); `stop` lets go
 * of the microphone. Nothing heard is kept or sent anywhere.
 */
export function watchMicLevel(): { level: () => number; stop: () => void } {
  let stopped = false
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let read: () => number = () => 0
  const release = () => {
    read = () => 0
    stream?.getTracks().forEach((track) => track.stop())
    void context?.close().catch(() => {})
    stream = undefined
    context = undefined
  }
  void (async () => {
    try {
      const Context = audioContextClass()
      if (!Context) return
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (stopped) return release()
      context = new Context()
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      context.createMediaStreamSource(stream).connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      read = () => {
        analyser.getByteTimeDomainData(samples)
        return levelOf(samples)
      }
      noteDevice('voice', 'mic level on')
    } catch (error) {
      if (!stopped) noteDevice('voice', 'mic level unavailable', { error: errorLine(error) })
      release()
    }
  })()
  return {
    level: () => read(),
    stop: () => {
      stopped = true
      release()
    },
  }
}

const heardListeners = new Set<() => void>()

/** A recognizer heard something: words, or talking starting. Where the level cannot be measured, this moves the bars. */
export function soundHeard(): void {
  heardListeners.forEach((listener) => listener())
}

export function onSoundHeard(listener: () => void): () => void {
  heardListeners.add(listener)
  return () => { heardListeners.delete(listener) }
}
