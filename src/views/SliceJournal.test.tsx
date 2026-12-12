import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { VaultStore } from '../companion/githubVault'
import { SliceJournal } from './SliceJournal'

const vault: VaultStore = {
  async listNotes() { return [] },
  async readNote() { throw Object.assign(new Error('missing'), { status: 404 }) },
  async writeNote() { return { sha: '' } },
  async appendNote() { return { sha: '' } },
  async deleteNote() {},
}

it('starts a slice entry from a quick button on the journal page, not a box on the card', () => {
  const html = renderToStaticMarkup(<SliceJournal slice="family" vault={vault} onNew={() => {}} />)
  expect(html).toContain('aria-label="new entry · family"')
  expect(html).toContain('>new entry</button>')
  expect(html).not.toContain('<input')
  expect(html).not.toContain('add a note')
})

it('draws no button where there is no journal page to open', () => {
  expect(renderToStaticMarkup(<SliceJournal slice="family" vault={vault} />)).not.toContain('new entry')
})
