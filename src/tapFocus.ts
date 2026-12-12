// Issue #57: a tap or a click never flashes anything, on any screen or control. The phone's own tap highlight is
// cleared for the whole page (it is inherited, so `html` carries it to everything), and a focus that came from a
// pointer draws no ring. A focus reached from the keyboard still draws the accent ring (`:focus-visible` in styles.css).
// It lives here rather than in styles.css because vitest hands a test every stylesheet as an empty string, and
// tapFocus.test.ts holds these rules.
export const tapFocusCss = [
  'html { -webkit-tap-highlight-color: transparent; }',
  ':focus:not(:focus-visible) { outline: none; }',
].join('\n')

export const tapFocusId = 'tap-focus'

type StyleDoc = {
  getElementById(id: string): unknown
  createElement(tag: 'style'): { id: string; textContent: string | null }
  head: { append(node: never): void }
}

// Called once before the first paint. A second call adds nothing.
export function quietTaps(doc: StyleDoc = document as unknown as StyleDoc): void {
  if (doc.getElementById(tapFocusId)) return
  const style = doc.createElement('style')
  style.id = tapFocusId
  style.textContent = tapFocusCss
  doc.head.append(style as never)
}
