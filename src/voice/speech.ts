// A thin layer over the browser's own speech APIs, so the chat can listen and talk without a service or a key.
// On Android Chrome recognition goes through Google's recognizer and needs the network; synthesis is on-device.
// Inside the android shell the same two calls go to the phone's recognizer and speech engine instead.
import { isNativeApp } from '../native/platform'
import { listenNatively, speakNatively } from './nativeSpeech'
import { errorLine, noteDevice } from '../deviceLog'
import { soundHeard } from './micLevel'

export type ListenEnd = 'done' | 'silence' | 'blocked' | 'unavailable' | 'cancelled' | 'error'
/** `speech` says someone has started talking in this stretch, from a recognizer that gives no words until the stretch is over. */
export type ListenEvent = { kind: 'interim'; text: string } | { kind: 'final'; text: string } | { kind: 'speech' } | { kind: 'end'; reason: ListenEnd }

type Recognizer = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

function recognizerClass(): (new () => Recognizer) | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as Window & { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/**
 * Whether a space may be spoken to. The recognizers here (the browser's, and Android's through the shell) send the audio
 * to Microsoft or Google to be written down, so work is typed only: no mic, and no reply read aloud.
 */
export function voiceAllowed(domain: 'personal' | 'work'): boolean {
  return domain !== 'work'
}

export function recognitionSupported(): boolean {
  return isNativeApp() || recognizerClass() !== undefined
}

export function synthesisSupported(): boolean {
  return isNativeApp() || (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function')
}

/**
 * The browser recognizer's error codes as endings. `aborted` the app did not ask for (chrome drops a recognizer that was
 * started too soon after the last) is a passing error, not a stop: taking it for one ended listening with nothing said.
 */
export function endReason(code: string): ListenEnd {
  if (code === 'no-speech') return 'silence'
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'blocked'
  if (code === 'network' || code === 'audio-capture') return 'unavailable'
  return 'error'
}

/**
 * Listens for one stretch of speech. Interim text streams in; the final text arrives once, right before `end`. Returns a cancel.
 * The recognizer ends a stretch at the first pause unless `continuous`, so a whole message is heard with `dictate`.
 */
export function listen(on: (event: ListenEvent) => void, lang = navigator.language, continuous = false): () => void {
  if (isNativeApp()) return listenNatively(on, lang)
  const Recognition = recognizerClass()
  if (!Recognition) {
    noteDevice('voice', 'no recognizer in this browser', undefined, true)
    on({ kind: 'end', reason: 'unavailable' })
    return () => {}
  }
  const recognizer = new Recognition()
  recognizer.lang = lang
  recognizer.continuous = continuous
  recognizer.interimResults = true
  let text = ''
  let reason: ListenEnd = 'done'
  let finished = false

  recognizer.onresult = (event) => {
    text = Array.from(event.results).map((result) => result[0]?.transcript ?? '').join('').trim()
    on({ kind: 'interim', text })
  }
  recognizer.onerror = (event) => {
    if (reason === 'cancelled') return
    reason = endReason(event.error)
    if (reason !== 'silence') noteDevice('voice', 'recognizer error', { code: event.error }, true)
  }
  recognizer.onend = () => {
    if (finished) return
    finished = true
    if (text && reason !== 'cancelled') on({ kind: 'final', text })
    on({ kind: 'end', reason: text ? 'done' : reason })
  }
  try {
    recognizer.start()
  } catch (error) {
    finished = true
    noteDevice('voice', 'recognizer did not start', { error: errorLine(error) }, true)
    on({ kind: 'end', reason: 'error' })
  }
  return () => {
    if (finished) return
    reason = 'cancelled'
    text = ''
    recognizer.abort()
  }
}

export type DictationEnd = 'pause' | 'silence' | 'stopped' | 'blocked' | 'unavailable' | 'error'
/** How long the speaker can stop mid-message before it counts as finished. */
export const pauseMs = 2000
/** How long to wait for a first word before giving up. */
export const silenceMs = 8000
/** How many times in a row a stretch that failed is started again before the failure is reported. */
export const retries = 3
/** The wait before the first retry; each one after waits that much longer. */
export const retryMs = 400

// Chrome on android repeats earlier words in every result when left running, so there each stretch ends at a pause and the next one starts.
function staysOpen(): boolean {
  return typeof navigator !== 'undefined' && !/android/i.test(navigator.userAgent)
}

/**
 * Hears one whole message. The recognizer stops at every breath, so stretches are chained and their words joined;
 * the message ends only after `pauseMs` without a new word. `text` gets everything heard so far each time it grows.
 * `end` comes once, with the reason; the words stay with whoever was given them. Returns a cancel, which ends it silently.
 */
export function dictate(
  on: { text: (text: string) => void; end: (reason: DictationEnd) => void },
  options: { pauseMs?: number; silenceMs?: number; hear?: typeof listen } = {},
): () => void {
  const hear = options.hear ?? listen
  const pause = options.pauseMs ?? pauseMs
  const silence = options.silenceMs ?? silenceMs
  let committed = ''
  let stretch = ''
  let stretches = 0
  // Stretches that failed in a row. A recognizer that is busy, or was asked again too soon, fails once and then works.
  let failures = 0
  // Someone is mid-sentence in a stretch that has given no words yet. Neither clock runs until it is over.
  let speaking = false
  let finished = false
  let cancelStretch = () => {}
  let pauseTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let restartTimer: ReturnType<typeof setTimeout> | undefined
  const total = () => [committed, stretch].filter(Boolean).join(' ')
  const close = () => {
    finished = true
    clearTimeout(pauseTimer)
    clearTimeout(silenceTimer)
    clearTimeout(restartTimer)
    cancelStretch()
  }
  const finish = (reason: DictationEnd) => {
    if (finished) return
    close()
    noteDevice('voice', 'message ended', { reason, stretches, chars: total().length }, reason === 'blocked' || reason === 'unavailable' || reason === 'error')
    on.end(reason)
  }
  /** Starts the clock that fits: the pause after words, or the wait for a first one. */
  const wait = () => {
    clearTimeout(pauseTimer)
    clearTimeout(silenceTimer)
    if (total()) pauseTimer = setTimeout(() => finish('pause'), pause)
    else silenceTimer = setTimeout(() => finish('silence'), silence)
  }
  const heard = () => {
    wait()
    on.text(total())
  }
  const start = () => {
    const startedAt = Date.now()
    stretches += 1
    cancelStretch = hear((event) => {
      if (finished) return
      if (event.kind !== 'end') {
        failures = 0
        // The waveform moves with it where the microphone's level cannot be measured (issue #51).
        soundHeard()
      }
      if (event.kind === 'interim') {
        if (event.text === stretch) return
        stretch = event.text
        if (total()) heard()
      } else if (event.kind === 'speech') {
        speaking = true
        clearTimeout(pauseTimer)
        clearTimeout(silenceTimer)
      } else if (event.kind === 'final') {
        speaking = false
        stretch = ''
        committed = [committed, event.text].filter(Boolean).join(' ')
        heard()
      } else if (event.reason === 'done' || event.reason === 'silence') {
        // The talking came to nothing (a cough, a word not made out): the clock it stopped starts again.
        if (speaking) {
          speaking = false
          wait()
        }
        // A stretch that ends at once would otherwise spin; give the recognizer a moment.
        restartTimer = setTimeout(start, Date.now() - startedAt < 500 ? 300 : 0)
      } else if (event.reason === 'error' && failures < retries) {
        failures += 1
        if (speaking) {
          speaking = false
          wait()
        }
        noteDevice('voice', 'stretch failed, trying again', { failures })
        restartTimer = setTimeout(start, retryMs * failures)
      } else {
        finish(event.reason === 'cancelled' ? 'stopped' : event.reason)
      }
    }, undefined, staysOpen())
  }
  wait()
  start()
  return () => { if (!finished) close() }
}

/** Turns the model's markdown into something worth hearing: no symbols, links read as their text, code skipped. */
export function speakable(markdown: string): string {
  const lines = markdown
    .replace(/```[\s\S]*?```/g, ' code. ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .split('\n')
    .map((line) => line
      .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/, '')
      .replace(/^\s{0,3}#{1,6}\s+/, '')
      .replace(/^\s*>\s?/, '')
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/^\s*\|/, '').replace(/\|\s*$/, '').replace(/\s*\|\s*/g, ', ')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean)
  return lines.map((line) => /[.!?:;,]$/.test(line) ? line : `${line}.`).join(' ')
}

/** Splits long text at sentence ends so no single utterance is long enough to be cut off. */
export function chunksForSpeech(text: string, max = 200): string[] {
  const chunks: string[] = []
  let current = ''
  for (const sentence of text.match(/[^.!?]+[.!?]*\s*/g) ?? [text]) {
    if (current && current.length + sentence.length > max) {
      chunks.push(current.trim())
      current = ''
    }
    current += sentence
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices()
  const prefix = lang.split('-')[0]
  return voices.find((voice) => voice.lang === lang && voice.localService)
    ?? voices.find((voice) => voice.lang === lang)
    ?? voices.find((voice) => voice.lang.startsWith(prefix))
}

/** Speaks text aloud. `done` settles when the last chunk ends or is cancelled; it never rejects. */
export function speak(text: string, lang = navigator.language): { done: Promise<void>; cancel: () => void } {
  if (!text.trim()) return { done: Promise.resolve(), cancel: () => {} }
  if (isNativeApp()) return speakNatively(text, lang)
  if (!synthesisSupported()) return { done: Promise.resolve(), cancel: () => {} }
  speechSynthesis.cancel()
  const voice = pickVoice(lang)
  const chunks = chunksForSpeech(text)
  let settle = () => {}
  const done = new Promise<void>((resolve) => { settle = resolve })
  let remaining = chunks.length
  const finishOne = () => { if (--remaining <= 0) settle() }
  for (const chunk of chunks) {
    const utterance = new SpeechSynthesisUtterance(chunk)
    utterance.lang = lang
    if (voice) utterance.voice = voice
    utterance.onend = finishOne
    utterance.onerror = finishOne
    speechSynthesis.speak(utterance)
  }
  return {
    done,
    cancel: () => {
      speechSynthesis.cancel()
      settle()
    },
  }
}
