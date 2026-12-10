import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { holdUpdates } from '../appUpdate'
import type { VaultStore } from '../companion/githubVault'
import type { RatedSlice } from '../domain/sliceRating'
import { dayLabel } from '../journal/journal'
import { addSliceNote, sliceEntries } from '../journal/sliceNotes'
import type { TaggedEntry } from '../journal/sliceTags'
import { offlineNotes } from '../notes/offline'
import { Card, Empty } from '../ui'

/**
 * The journal entries tagged with a slice, and a line to add a note to it. A note added here is a journal entry
 * in today's file with the slice's tag under it, so it is in the journal as well.
 */
export function SliceJournal({ slice, vault, onOpen }: { slice: RatedSlice; vault: VaultStore; onOpen?: (path: string) => void }) {
  const kept = useMemo(() => offlineNotes(vault), [vault])
  const [entries, setEntries] = useState<(TaggedEntry & { path: string })[]>()
  const [words, setWords] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string>()

  const load = useCallback(async () => {
    try {
      setEntries(await sliceEntries(kept, slice))
    } catch {
      setEntries((current) => current ?? [])
    }
  }, [kept, slice])
  useEffect(() => {
    let live = true
    void sliceEntries(kept, slice).then((found) => { if (live) setEntries(found) }, () => { if (live) setEntries((current) => current ?? []) })
    return () => { live = false }
  }, [kept, slice])

  useEffect(() => (saving || words.trim() ? holdUpdates() : undefined), [saving, words])

  async function add(event: FormEvent) {
    event.preventDefault()
    const text = words.trim()
    if (!text || saving) return
    setSaving(true)
    setProblem(undefined)
    try {
      await addSliceNote(kept, text, slice)
      setWords('')
      await load()
    } catch {
      setProblem("couldn't save · your words are still here")
    } finally {
      setSaving(false)
    }
  }

  return <Card className="slice-detail slice-journal" title="journal">
    <form className="add-line" onSubmit={(event) => { void add(event) }}>
      <input aria-label={`add a note · ${slice}`} placeholder="add a note" value={words} onChange={(event) => setWords(event.target.value)} />
      <button className="primary" type="submit" disabled={!words.trim() || saving}>add</button>
    </form>
    {problem && <p className="journal-problem" role="alert">{problem}</p>}
    {entries === undefined
      ? <Empty>loading</Empty>
      : entries.length
        ? <ul className="slice-notes" aria-label={`journal · ${slice}`}>{entries.map((entry, index) => <li key={`${entry.path} ${entry.time ?? ''} ${index}`}>
          <button className="note-card" type="button" disabled={!onOpen} onClick={() => onOpen?.(entry.path)}>
            <small>{dayLabel(entry.day)}{entry.time ? ` · ${entry.time}` : ''}</small>
            {entry.words && <span className="note-card-title">{entry.words}</span>}
          </button>
        </li>)}</ul>
        : <Empty>no entries yet</Empty>}
  </Card>
}
