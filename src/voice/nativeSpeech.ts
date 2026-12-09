// The android shell's webview has no speech recognition and unreliable speech synthesis, so inside the shell
// both go through the phone's own recognizer and text-to-speech engine. Same contract as the browser versions.
import { errorLine, noteDevice } from '../deviceLog'
import type { ListenEnd, ListenEvent } from './speech'

export function nativeEndReason(message: string): ListenEnd {
  const text = message.toLowerCase()
  if (text.includes('no match') || text.includes('no speech')) return 'silence'
  if (text.includes('permission')) return 'blocked'
  if (text.includes('network') || text.includes('not available') || text.includes('audio')) return 'unavailable'
  // "RecognitionService busy", "Client side error" and the rest: android's recognizer gives these when a stretch is
  // started straight after the last one ended, and works when asked again. `dictate` tries again before giving up.
  return 'error'
}

/**
 * One utterance through android's recognizer. No interim text arrives this way; the final text comes when it ends,
 * so `speech` is passed on when talking starts and the wait for that text is not taken for quiet.
 */
export function listenNatively(on: (event: ListenEvent) => void, lang: string): () => void {
  let cancelled = false
  let stop: (() => Promise<void>) | undefined
  const end = (reason: ListenEnd) => on({ kind: 'end', reason: cancelled ? 'cancelled' : reason })
  void (async () => {
    let started: { remove(): Promise<void> } | undefined
    try {
      const { SpeechRecognition } = await import('@capacitor-community/speech-recognition')
      stop = () => SpeechRecognition.stop()
      if (!(await SpeechRecognition.available()).available) {
        noteDevice('voice', 'phone has no recognizer', undefined, true)
        return end('unavailable')
      }
      const permission = (await SpeechRecognition.requestPermissions()).speechRecognition
      if (permission !== 'granted') {
        noteDevice('voice', 'microphone not allowed', { permission }, true)
        return end('blocked')
      }
      if (cancelled) return end('cancelled')
      started = await SpeechRecognition.addListener('listeningState', (state) => {
        if (state.status === 'started' && !cancelled) on({ kind: 'speech' })
      })
      const { matches } = await SpeechRecognition.start({ language: lang, maxResults: 1, partialResults: false, popup: false })
      const text = matches?.[0]?.trim() ?? ''
      if (cancelled || !text) return end('silence')
      on({ kind: 'final', text })
      end('done')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const reason = nativeEndReason(message)
      // The recognizer's own words for it, which the four endings flatten. A stretch that heard nothing is not a problem.
      if (!cancelled && reason !== 'silence') noteDevice('voice', 'recognizer error', { error: errorLine(error), lang }, true)
      end(reason)
    } finally {
      void started?.remove().catch(() => {})
    }
  })()
  return () => {
    cancelled = true
    void stop?.().catch(() => {})
  }
}

/** Reads text through android's text-to-speech engine. `done` settles when it finishes or is stopped; never rejects. */
export function speakNatively(text: string, lang: string): { done: Promise<void>; cancel: () => void } {
  let stop: (() => Promise<void>) | undefined
  let settle = () => {}
  const done = new Promise<void>((resolve) => { settle = resolve })
  void (async () => {
    try {
      const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
      stop = () => TextToSpeech.stop()
      await TextToSpeech.speak({ text, lang, rate: 1.0 })
    } catch (error) {
      // Nothing to hear is not worth an error on screen; the caller moves on either way.
      noteDevice('voice', 'reading aloud failed', { error: errorLine(error), lang }, true)
    } finally {
      settle()
    }
  })()
  return {
    done,
    cancel: () => {
      void stop?.().catch(() => {})
      settle()
    },
  }
}
