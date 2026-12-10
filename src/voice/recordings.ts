import { errorLine, noteDevice } from '../deviceLog'
import { Voice, hasVoicePlugin, recordingUrl } from '../native/voice'

/**
 * What was said while no recognizer could hear it. The microphone is recorded to a file on the phone, and the file is
 * written down when a recognizer is there again. The words then land where they were being said, as a draft: in the
 * chat's message box, never sent, or in the note. The sound stays on the phone and is deleted once it has been written down.
 */

const recordingsKey = 'my-brain.voice.recordings.v1'
/** A recording nothing could write down is kept this long, to be played or deleted, and then leaves on its own. */
export const recordingKeptDays = 14

/** `where` is `chat`, or the path of the note it was said in. */
export type Recording = { id: string; at: string; ms: number; path: string; where: string; tries: number }

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function storage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

export function loadRecordings(store: StorageLike | undefined = storage()): Recording[] {
  try {
    const kept = JSON.parse(store?.getItem(recordingsKey) ?? '[]') as Recording[]
    return Array.isArray(kept) ? kept.filter((item) => item && typeof item.id === 'string' && typeof item.where === 'string') : []
  } catch {
    return []
  }
}

const listeners = new Set<() => void>()

function saveRecordings(recordings: Recording[], store: StorageLike | undefined = storage()): void {
  try {
    store?.setItem(recordingsKey, JSON.stringify(recordings))
  } catch {
    // The file is still on the phone; only the list of them could not be kept.
  }
  listeners.forEach((listener) => listener())
}

/** Told whenever a recording is kept, written down or deleted. Returns the way to stop being told. */
export function onRecordings(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The recordings past their days, and the ones still kept. */
export function splitOld(recordings: Recording[], now: string): { kept: Recording[]; old: Recording[] } {
  const oldest = new Date(new Date(now).getTime() - recordingKeptDays * 86_400_000).toISOString()
  return { kept: recordings.filter((item) => item.at >= oldest), old: recordings.filter((item) => item.at < oldest) }
}

/** `0:42`, `12:05`. */
export function lengthLabel(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Whether this device can record when it cannot hear. Only the phone app, and only one that has the plugin. */
export function canRecord(): boolean {
  return hasVoicePlugin()
}

/** Starts recording. False when it could not, and the old ending stands. */
export async function startRecording(): Promise<boolean> {
  if (!canRecord()) return false
  try {
    await Voice.record()
    noteDevice('voice', 'recording instead')
    return true
  } catch (error) {
    noteDevice('voice', 'recording did not start', { error: errorLine(error) }, true)
    return false
  }
}

/** Ends the recording and keeps it for `where`. Nothing is kept of one too short to hold a word. */
export async function stopRecording(where: string): Promise<Recording | undefined> {
  try {
    const { id, ms, path } = await Voice.stopRecording()
    noteDevice('voice', 'recording kept', { seconds: Math.round(ms / 1000), where: where === 'chat' ? 'chat' : 'note' })
    if (ms < 500) {
      void Voice.remove({ id }).catch(() => {})
      return undefined
    }
    const recording: Recording = { id, at: new Date().toISOString(), ms, path, where, tries: 0 }
    saveRecordings([...loadRecordings(), recording])
    return recording
  } catch (error) {
    noteDevice('voice', 'recording did not stop', { error: errorLine(error) }, true)
    return undefined
  }
}

export async function removeRecording(id: string): Promise<void> {
  saveRecordings(loadRecordings().filter((item) => item.id !== id))
  await Voice.remove({ id }).catch(() => {})
}

/** Plays a recording through the page. */
export function playRecording(recording: Recording): void {
  void new Audio(recordingUrl(recording.path)).play().catch((error: unknown) => noteDevice('voice', 'recording did not play', { error: errorLine(error) }, true))
}

let writing = false

/**
 * Writes down every recording waiting for `where`, oldest first, and hands each one's words to `land`. One that is
 * written down is deleted, also when nothing was said in it. One that cannot be written down yet stays for the next time.
 */
export async function writeDownRecordings(where: string, land: (text: string) => void, lang = navigator.language): Promise<void> {
  if (!canRecord() || writing) return
  writing = true
  try {
    const { kept, old } = splitOld(loadRecordings(), new Date().toISOString())
    if (old.length) {
      saveRecordings(kept)
      for (const item of old) void Voice.remove({ id: item.id }).catch(() => {})
    }
    for (const recording of kept.filter((item) => item.where === where)) {
      try {
        const { text, onDevice } = await Voice.transcribe({ id: recording.id, lang })
        noteDevice('voice', 'recording written down', { chars: text.length, through: onDevice ? 'phone itself' : 'phone' })
        // Landed before the sound is deleted: words with nowhere to go yet leave the recording waiting.
        if (text.trim()) land(text.trim())
        await removeRecording(recording.id)
      } catch (error) {
        noteDevice('voice', 'recording not written down', { error: errorLine(error), tries: recording.tries + 1 }, recording.tries === 0)
        saveRecordings(loadRecordings().map((item) => item.id === recording.id ? { ...item, tries: item.tries + 1 } : item))
        // A recognizer that could not take this one will not take the next either.
        break
      }
    }
  } finally {
    writing = false
  }
}
