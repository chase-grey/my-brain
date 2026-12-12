import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Waveform } from './Waveform'
import { barHalves } from './micLevel'
import chat from '../companion/ChatView.tsx?raw'
import notes from '../notes/NotesView.tsx?raw'

// Issue #51: the waveform button looks the same at rest as it always has, and while the app listens it is filled
// with the accent (`.composer-mic.is-listening`, `.notes-mic.is-listening` in styles.css) and drawn as bars that
// follow the sound. vitest hands a stylesheet to a test as an empty string, so what is held here is the markup.

describe('the waveform', () => {
  it('is the plain stroke icon when not listening', () => {
    const html = renderToStaticMarkup(<Waveform live={false} />)
    expect(html).toContain('d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"')
    expect(html).not.toContain('is-live')
    expect(html).not.toContain('<line')
  })

  it('is five bars that can move while listening, starting at the quiet level', () => {
    const html = renderToStaticMarkup(<Waveform live />)
    expect(html).toContain('class="waveform is-live"')
    expect(html).toContain('aria-hidden="true"')
    expect(html.match(/<line /g)).toHaveLength(5)
    const middle = barHalves(0)[2]
    expect(html).toContain(`x1="12" x2="12" y1="${12 - middle}" y2="${12 + middle}"`)
  })

  it('wears the button’s color, never one of its own', () => {
    const html = renderToStaticMarkup(<Waveform live />)
    expect(html).toContain('stroke="currentColor"')
    expect(html).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i)
  })

  it('is live in the chat while listening or recording, and in a note while listening', () => {
    expect(chat).toContain("<Waveform live={voice.state === 'listening' || voice.state === 'recording'} />")
    expect(chat).toContain('composer-mic${voice.state !== \'idle\' ? ` is-${voice.state}` : \'\'}')
    expect(notes).toContain('<Waveform live={listening} />')
    expect(notes).toContain("notes-mic${listening ? ' is-listening' : ''}")
  })
})
