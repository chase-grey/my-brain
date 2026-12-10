import type { RatedSlice } from '../domain/sliceRating'
import { keepUnsaved, loadOps, loadUnsaved, mergeNote, withPending } from '../notes/notes'
import { syncNotes, unreachable, type OfflineVault } from '../notes/offline'
import { journalPath } from './journal'
import { journalFiles, taggedIn, withSliceNote, type TaggedEntry } from './sliceTags'

// A slice's journal: the entries tagged with it, and a note added from the slice, which is a journal entry tagged with it.
// Both go through the notes' own device copy and queue, so they work with no connection like any note.

const missing = (error: unknown) => (error as { status?: number } | undefined)?.status === 404

/** How many journal days are read from the vault at once when the device has no copy of them. */
const readAtOnce = 4

/** The day's file as this device knows it: words waiting to go up first, then the device's copy, then the vault. */
async function dayContent(vault: OfflineVault, path: string, sha: string): Promise<string> {
  const waiting = loadUnsaved()[path]
  if (waiting) return waiting.content
  const copy = await vault.mirror.get(path).catch(() => undefined)
  if (copy && (!sha || copy.sha === sha)) return copy.content
  return (await vault.readNote(path)).content
}

/** Every journal entry tagged with this slice, newest first. A day that cannot be read is left out. */
export async function sliceEntries(vault: OfflineVault, slice: RatedSlice): Promise<(TaggedEntry & { path: string })[]> {
  const files = journalFiles(withPending(await vault.listNotes(), Object.keys(loadUnsaved()), loadOps()))
  const found = new Map<string, (TaggedEntry & { path: string })[]>()
  const todo = [...files]
  await Promise.all(Array.from({ length: readAtOnce }, async () => {
    for (let file = todo.shift(); file; file = todo.shift()) {
      try {
        const content = await dayContent(vault, file.path, file.sha)
        found.set(file.path, taggedIn(file.day, content, slice).map((entry) => ({ ...entry, path: file.path })))
      } catch {
        // Not on this device and the vault did not answer: the rest still show.
      }
    }
  }))
  return files.flatMap((file) => found.get(file.path) ?? [])
}

/**
 * A note added from a slice: a new entry at the end of today's journal, the words and then the slice's tag.
 * It waits on the device and goes up with the notes' queue, merged the way any save is.
 */
export async function addSliceNote(vault: OfflineVault, words: string, slice: RatedSlice, at = new Date()): Promise<void> {
  if (!words.trim()) return
  const path = journalPath(at.toLocaleDateString('en-CA'))
  const stored = await vault.readNote(path).then(({ content }) => content, (error: unknown) => {
    if (missing(error) || unreachable(error)) return ''
    throw error
  })
  const waiting = loadUnsaved()[path]
  const current = waiting ? mergeNote(waiting.base, waiting.content, stored) : stored
  keepUnsaved(path, { content: withSliceNote(current, at, words, slice), base: stored })
  await syncNotes(vault)
}
