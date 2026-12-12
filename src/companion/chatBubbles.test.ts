import { describe, expect, it } from 'vitest'
import chat from './ChatView.tsx?raw'

// Issue #81: every reply in the chat comes back in a bubble, apart from what was said. The bubble's look is
// `.turn.assistant.bubble` in styles.css; vitest hands a stylesheet to a test as an empty string, so what is held
// here is that every reply is drawn with that class and what was said is not.

function rootClass(component: string): string {
  const body = chat.match(new RegExp(`export function ${component}\\(\\) \\{[\\s\\S]*?\\n\\}`))?.[0] ?? ''
  return body.match(/MessagePrimitive\.Root className="([^"]*)"/)?.[1] ?? ''
}

describe('reply bubbles', () => {
  it('puts every reply in a bubble of its own', () => {
    const reply = rootClass('AssistantMessage').split(' ')
    expect(reply).toEqual(expect.arrayContaining(['turn', 'assistant', 'bubble']))
  })

  it('keeps it apart from what was said', () => {
    const said = rootClass('UserMessage').split(' ')
    expect(said).toContain('user')
    expect(said).not.toContain('assistant')
  })

  it('shows the reply on its way in the same bubble', () => {
    expect(chat).toMatch(/className="turn assistant bubble is-pending"/)
  })
})
