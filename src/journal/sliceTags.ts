import type { VaultNote } from '../companion/githubVault'
import { CONNECTION_PARTS } from '../domain/areas'
import { RING_DOMAINS } from '../domain/lifeRing'
import type { RatedSlice } from '../domain/sliceRating'
import { journalDay, withNewEntry } from './journal'

// A journal entry is tagged with a slice by writing its name as a hashtag in the entry: `#friends #body`.
// The tags are words in the file itself, so they go wherever the note goes (the vault, the device's copy, the pc)
// and a tag typed by hand counts the same as one picked from the menu. An entry is a time heading and what is under it.

/** The slices an entry can be tagged with, in the wheel's order. Connection is tagged by its three, never as a whole. */
export const SLICE_TAGS: RatedSlice[] = RING_DOMAINS.flatMap((domain): RatedSlice[] => domain === 'connection' ? [...CONNECTION_PARTS] : [domain])

// A tag is a word on its own: `#body`, also as the editor may write it back (`\#body`). `#bodyweight` is not a tag.
const tagPattern = new RegExp(`(^|\\s)\\\\?#(${SLICE_TAGS.join('|')})(?![\\w-])`, 'gi')
const headingLine = /^#{1,6}\s/
const tagsOnly = new RegExp(`^\\s*(?:\\\\?#(?:${SLICE_TAGS.join('|')})(?![\\w-])\\s*)+$`, 'i')

/** The slices named in these words, each once, in the wheel's order. */
export function tagsIn(words: string): RatedSlice[] {
  const found = new Set<string>()
  for (const match of words.matchAll(tagPattern)) found.add(match[2].toLowerCase())
  return SLICE_TAGS.filter((tag) => found.has(tag))
}

/** The words with the tags taken out, for showing an entry under its slice. */
export function withoutTags(words: string): string {
  return words.split('\n').filter((line) => !tagsOnly.test(line)).map((line) => line.replace(tagPattern, '$1').replace(/(\S)[ \t]{2,}/g, '$1 ').replace(/[ \t]+$/, '')).join('\n').trim()
}

/**
 * A day's file cut into its entries. The first part is whatever comes before the first heading (often nothing);
 * each part after it starts with its heading. Joined back with `\n` it is the file exactly.
 */
export function splitEntries(content: string): string[][] {
  const parts: string[][] = [[]]
  for (const line of content.split('\n')) {
    if (headingLine.test(line)) parts.push([line])
    else parts[parts.length - 1].push(line)
  }
  return parts
}

const joinEntries = (parts: string[][]) => parts.flat().join('\n')

/** The tags of one entry, counted as `splitEntries` counts them. */
export function entryTags(content: string, entry: number): RatedSlice[] {
  return tagsIn((splitEntries(content)[entry] ?? []).join('\n'))
}

/** The entry with this tag put on, or taken off when it is already there. The rest of the file is left byte for byte. */
export function toggleEntryTag(content: string, entry: number, tag: RatedSlice): string {
  const parts = splitEntries(content)
  const lines = parts[entry]
  if (!lines) return content
  const has = tagsIn(lines.join('\n')).includes(tag)
  // Blank lines at the end of the entry stay at its end, after the tags.
  let end = lines.length
  while (end > 0 && !lines[end - 1].trim()) end -= 1
  const body = lines.slice(0, end)
  const trail = lines.slice(end)
  if (has) {
    const one = new RegExp(`(^|\\s)\\\\?#${tag}(?![\\w-])`, 'gi')
    const kept = body.flatMap((line) => {
      if (!tagsIn(line).includes(tag)) return [line]
      const left = line.replace(one, '$1').replace(/(\S)[ \t]{2,}/g, '$1 ').replace(/[ \t]+$/, '')
      return left.trim() ? [tagsOnly.test(left) ? left.trim() : left] : []
    })
    while (kept.length && !kept[kept.length - 1].trim()) kept.pop()
    parts[entry] = [...kept, ...trail]
  } else {
    const last = body[body.length - 1]
    if (last !== undefined && tagsOnly.test(last)) body[body.length - 1] = `${last.replace(/\s+$/, '')} #${tag}`
    else body.push(...(body.length ? [''] : []), `#${tag}`)
    parts[entry] = [...body, ...(trail.length ? trail : [''])]
  }
  return joinEntries(parts)
}

/** A day's file with a new entry at the end holding these words and the slice's tag under them. */
export function withSliceNote(content: string, at: Date, words: string, tag: RatedSlice): string {
  return withNewEntry(content, at, `${words.trim()}\n\n#${tag}`)
}

/**
 * A day's file with a new entry started at the end for a slice: the time with the slice's tag beside it as the
 * heading (`## 3:04 pm #family`), then any words already waiting. The tag sits on the heading so the line to write
 * on is the last one, where the cursor starts, and the words never run into the tag.
 */
export function withTaggedEntry(content: string, at: Date, tag: RatedSlice, words = ''): string {
  const parts = splitEntries(withNewEntry(content, at, words))
  const last = parts[parts.length - 1]
  last[0] = `${last[0].replace(/[ \t]+$/, '')} #${tag}`
  return joinEntries(parts)
}

export type TaggedEntry = { day: string; time?: string; words: string }

/** The entries of one day's file tagged with this slice, newest first. */
export function taggedIn(day: string, content: string, tag: RatedSlice): TaggedEntry[] {
  return splitEntries(content.replace(/\r\n/g, '\n')).flatMap((lines, index) => {
    if (!tagsIn(lines.join('\n')).includes(tag)) return []
    const heading = index > 0 ? withoutTags(lines[0].replace(headingLine, '')).trim() : undefined
    const words = withoutTags((index > 0 ? lines.slice(1) : lines).join('\n'))
    return [{ day, ...(heading ? { time: heading } : {}), words }]
  }).reverse()
}

/** The journal's files, newest day first. */
export const journalFiles = (notes: VaultNote[]) => notes.flatMap((note) => {
  const day = journalDay(note.path)
  return day ? [{ day, path: note.path, sha: note.sha }] : []
}).sort((a, b) => b.day.localeCompare(a.day))
