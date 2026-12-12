import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AssistantRuntimeProvider, ComposerPrimitive, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react'
import { MessageBox, toMessage } from './ChatView'
import type { CompanionTurn } from './companionStore'

// Issue #75: the message box wears a light accent edge while it waits and the accent itself while it is typed in
// (`.composer-input` and `.composer-input:focus` in styles.css; styles.test.ts holds that both are theme colors).
// Vitest hands a stylesheet to a test as an empty string, so what is held here is that the box is drawn as
// `.composer-input` alone, with no inline style or other class that would cover the edge or its change on focus.

function boxTag(): string {
  function Box() {
    const runtime = useExternalStoreRuntime({ messages: [] as CompanionTurn[], convertMessage: toMessage, isRunning: false, onNew: async () => {} })
    return <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root><ComposerPrimitive.Root><MessageBox /></ComposerPrimitive.Root></ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  }
  return renderToStaticMarkup(<Box />).match(/<textarea[^>]*>/)?.[0] ?? ''
}

it('draws the message box with the class that carries its edge, and nothing over it', () => {
  const box = boxTag()
  expect(box).toContain('class="composer-input"')
  expect(box).not.toMatch(/\sstyle=/)
})
