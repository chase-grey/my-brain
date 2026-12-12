import { useEffect, useMemo, useState } from 'react'
import type { VaultStore } from '../companion/githubVault'
import type { RatedSlice } from '../domain/sliceRating'
import { dayLabel } from '../journal/journal'
import { sliceEntries } from '../journal/sliceNotes'
import type { TaggedEntry } from '../journal/sliceTags'
import { offlineNotes } from '../notes/offline'
import { Card, Empty } from '../ui'

/**
 * The journal entries tagged with a slice, and a button that opens a new one on the journal's own page: today's
 * file, full screen, with the slice's tag beside the time and the cursor under it, so it is in the journal as well.
 */
export function SliceJournal({ slice, vault, onOpen, onNew }: { slice: RatedSlice; vault: VaultStore; onOpen?: (path: string) => void; onNew?: (slice: RatedSlice) => void }) {
  const kept = useMemo(() => offlineNotes(vault), [vault])
  const [entries, setEntries] = useState<(TaggedEntry & { path: string })[]>()

  useEffect(() => {
    let live = true
    void sliceEntries(kept, slice).then((found) => { if (live) setEntries(found) }, () => { if (live) setEntries((current) => current ?? []) })
    return () => { live = false }
  }, [kept, slice])

  return <Card className="slice-detail slice-journal" title="journal" aside={onNew && <button className="pill" type="button" aria-label={`new entry · ${slice}`} onClick={() => onNew(slice)}>new entry</button>}>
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
