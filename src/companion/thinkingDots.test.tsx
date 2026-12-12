import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ThinkingDots } from './ChatView'
import chat from './ChatView.tsx?raw'

// Issue #77: while the reply is on its way the chat shows three large dots that hop one after another, in the accent
// and the text color (`.thinking-dot` and `thinking-hop` in styles.css). vitest hands a stylesheet to a test as an
// empty string, so what is held here is the markup the styles hang on.

describe('the reply on its way', () => {
  it('is three dots in the reply bubble, and nothing else', () => {
    const html = renderToStaticMarkup(<ThinkingDots />)
    expect(html).toMatch(/^<div class="turn assistant bubble is-pending"/)
    expect(html.match(/class="thinking-dot"/g)).toHaveLength(3)
    expect(html).not.toContain('…')
    expect(html).not.toContain('...')
  })

  it('still tells a screen reader it is waiting', () => {
    const html = renderToStaticMarkup(<ThinkingDots />)
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-label="thinking"')
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(3)
  })

  it('is what the chat shows while a reply runs', () => {
    expect(chat).toContain('<ThreadPrimitive.If running><ThinkingDots /></ThreadPrimitive.If>')
  })
})
