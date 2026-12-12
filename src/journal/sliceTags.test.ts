import { beforeEach, expect, it, vi } from 'vitest'
import type { VaultStore } from '../companion/githubVault'
import { loadUnsaved } from '../notes/notes'
import { MemoryMirror, OfflineVault, openNotes } from '../notes/offline'
import { addSliceNote, sliceEntries } from './sliceNotes'
import { entryTags, SLICE_TAGS, splitEntries, tagsIn, taggedIn, toggleEntryTag, withoutTags, withSliceNote, withTaggedEntry } from './sliceTags'

function fakeVault(start: Record<string, string>) {
  const files = new Map(Object.entries(start))
  const state = { down: false }
  const reach = () => { if (state.down) throw new TypeError('failed to fetch') }
  const remote: VaultStore = {
    async listNotes() { reach(); return [...files.keys()].map((path) => ({ path, sha: `${path}:${files.get(path)!.length}` })) },
    async readNote(path) {
      reach()
      if (!files.has(path)) throw Object.assign(new Error('missing'), { status: 404 })
      return { content: files.get(path)!, sha: `${path}:${files.get(path)!.length}` }
    },
    async writeNote(path, content) { reach(); files.set(path, content); return { sha: `${path}:${content.length}` } },
    async appendNote(path, text) { reach(); files.set(path, (files.get(path) ?? '') + text); return { sha: path } },
    async deleteNote(path) { reach(); files.delete(path) },
  }
  return { files, state, vault: new OfflineVault(remote, new MemoryMirror(), 200, 200) }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const at = new Date(2026, 10, 25, 15, 4)

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) }, removeItem: (key: string) => { data.delete(key) } })
  openNotes.clear()
})

it('tags with the slices in the wheel order, connection by its three', () => {
  expect(SLICE_TAGS).toEqual(['purpose', 'romantic', 'friends', 'family', 'body', 'mind', 'creativity', 'projects', 'money', 'rest'])
})

it('reads a slice named as a hashtag, typed by hand or written back by the editor, and nothing longer', () => {
  expect(tagsIn('met up with sam #friends, then #Body \\#rest #bodyweight #connection')).toEqual(['friends', 'body', 'rest'])
  expect(withoutTags('met up #friends today\n\n#body #rest')).toBe('met up today')
})

it('cuts a day into its entries and puts it back exactly', () => {
  const day = '## 8:10 am\n\nslept badly\n\n## 3:04 pm\n\nthe garden\n'
  expect(splitEntries(day)).toEqual([[], ['## 8:10 am', '', 'slept badly', ''], ['## 3:04 pm', '', 'the garden', '']])
})

it('puts a tag on one entry and takes it off again, leaving the rest of the day as it was', () => {
  const day = '## 8:10 am\n\nslept badly\n\n## 3:04 pm\n\nthe garden\n'
  const one = toggleEntryTag(day, 1, 'body')
  expect(one).toBe('## 8:10 am\n\nslept badly\n\n#body\n\n## 3:04 pm\n\nthe garden\n')
  const two = toggleEntryTag(one, 1, 'rest')
  expect(two).toBe('## 8:10 am\n\nslept badly\n\n#body #rest\n\n## 3:04 pm\n\nthe garden\n')
  expect(entryTags(two, 1)).toEqual(['body', 'rest'])
  expect(entryTags(two, 2)).toEqual([])
  const three = toggleEntryTag(two, 1, 'body')
  expect(three).toBe('## 8:10 am\n\nslept badly\n\n#rest\n\n## 3:04 pm\n\nthe garden\n')
  expect(toggleEntryTag(three, 1, 'rest')).toBe(day)
  expect(toggleEntryTag('## 3:04 pm\n\nmet up #friends today\n', 1, 'friends')).toBe('## 3:04 pm\n\nmet up today\n')
  expect(toggleEntryTag('## 3:04 pm\n\nthe garden\n', 1, 'creativity')).toBe('## 3:04 pm\n\nthe garden\n\n#creativity\n')
})

it('makes a note from a slice a new entry at the end of the day with the slice tag under it', () => {
  expect(withSliceNote('## 8:10 am\n\nslept badly\n', at, ' called mum ', 'family')).toBe('## 8:10 am\n\nslept badly\n\n## 3:04 pm\n\ncalled mum\n\n#family\n')
})

it('starts a new entry from a slice with its tag beside the time, so the line to write on is last', () => {
  expect(withTaggedEntry('', at, 'family')).toBe('## 3:04 pm #family\n')
  expect(withTaggedEntry('## 8:10 am\n\nslept badly\n', at, 'body')).toBe('## 8:10 am\n\nslept badly\n\n## 3:04 pm #body\n')
  expect(withTaggedEntry('## 8:10 am\n\nslept badly\n', at, 'rest', 'words kept from before')).toBe('## 8:10 am\n\nslept badly\n\n## 3:04 pm #rest\n\nwords kept from before\n')
  // Only the new entry is tagged, and the slice finds it under its time alone, typed under or written back by the editor.
  const day = `${withTaggedEntry('## 8:10 am\n\nslept badly\n', at, 'family')}\ncalled mum\n`
  expect(entryTags(day, 1)).toEqual([])
  expect(entryTags(day, 2)).toEqual(['family'])
  expect(taggedIn('2026-11-25', day, 'family')).toEqual([{ day: '2026-11-25', time: '3:04 pm', words: 'called mum' }])
  expect(taggedIn('2026-11-25', '## 3:04 pm \\#family\n\ncalled mum\n', 'family')).toEqual([{ day: '2026-11-25', time: '3:04 pm', words: 'called mum' }])
  // The tag menu takes it off the heading like any other.
  expect(toggleEntryTag('## 3:04 pm #family\n\ncalled mum\n', 1, 'family')).toBe('## 3:04 pm\n\ncalled mum\n')
})

it('finds the entries of a day tagged with a slice, newest first, without their tags', () => {
  const day = '## 8:10 am\n\nrang dad #family\n\n## noon\n\nran\n\n#body\n\n## 3:04 pm\n\ncalled mum\n\n#family\n'
  expect(taggedIn('2026-11-25', day, 'family')).toEqual([
    { day: '2026-11-25', time: '3:04 pm', words: 'called mum' },
    { day: '2026-11-25', time: '8:10 am', words: 'rang dad' },
  ])
  expect(taggedIn('2026-11-25', day, 'mind')).toEqual([])
})

it('saves a note from a slice into the journal, where the slice then finds it with the entries tagged by hand', async () => {
  const { vault, files } = fakeVault({
    'notes/journal/2026/2026-11-25.md': '## 8:10 am\n\nslept badly\n',
    'notes/journal/2026/2026-11-20.md': '## 9:00 am\n\nlunch with gran #family\n',
    'notes/journal/2026/2026-11-21.md': '## 9:00 am\n\nnothing tagged\n',
    'notes/songs.md': 'la #family',
  })
  await addSliceNote(vault, 'called mum', 'family', at)
  expect(files.get('notes/journal/2026/2026-11-25.md')).toBe('## 8:10 am\n\nslept badly\n\n## 3:04 pm\n\ncalled mum\n\n#family\n')
  expect(loadUnsaved()).toEqual({})
  expect(await sliceEntries(vault, 'family')).toEqual([
    { day: '2026-11-25', time: '3:04 pm', words: 'called mum', path: 'notes/journal/2026/2026-11-25.md' },
    { day: '2026-11-20', time: '9:00 am', words: 'lunch with gran', path: 'notes/journal/2026/2026-11-20.md' },
  ])
})

it('keeps a note from a slice on the device with no connection, and still shows it under the slice', async () => {
  const { vault, files, state } = fakeVault({ 'notes/journal/2026/2026-11-20.md': '## 9:00 am\n\nran\n' })
  await vault.listNotes()
  await settle()
  state.down = true
  await addSliceNote(vault, 'long walk', 'rest', at)
  expect(files.has('notes/journal/2026/2026-11-25.md')).toBe(false)
  expect(loadUnsaved()['notes/journal/2026/2026-11-25.md']?.content).toBe('## 3:04 pm\n\nlong walk\n\n#rest\n')
  expect(await sliceEntries(vault, 'rest')).toEqual([{ day: '2026-11-25', time: '3:04 pm', words: 'long walk', path: 'notes/journal/2026/2026-11-25.md' }])
})
