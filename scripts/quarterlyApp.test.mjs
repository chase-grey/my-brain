// The app writes the block and the fixer reads it, in two files that share no code:
// the app's is browser code and the fixer's reaches the filesystem. This holds them together.
import { describe, expect, it } from 'vitest'
import { withQuarterly } from '../src/issues/quarterly.ts'
import { parseQuarterly } from './quarterly.mjs'

describe('what the app files for the quarterly', () => {
  it('is what the fixer reads', () => {
    const body = withQuarterly('The grab bar does nothing.', { kind: 'miss', words: 'nobody checked\nthat it works', pattern: 'Not looked at' })
    expect(parseQuarterly(body)).toEqual({ kind: 'miss', pattern: 'Not looked at', words: 'nobody checked that it works', only: false })
  })

  it('is nothing to fix when it is all there is', () => {
    expect(parseQuarterly(withQuarterly('', { kind: 'went well', words: 'that was quick' }))).toMatchObject({ kind: 'went well', pattern: '', only: true })
  })
})
