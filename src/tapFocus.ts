// Issue #57: a tap or a click never flashes anything, on any screen or control. The phone's own tap highlight is
// cleared for the whole page (it is inherited, so `html` carries it to everything), and a focus that came from a
// pointer draws no ring. A focus reached from the keyboard still draws the accent ring (`:focus-visible` in styles.css).
// It lives here rather than in styles.css because vitest hands a test every stylesheet as an empty string, and
// tapFocus.test.ts holds these rules.
// Issue #49: the tab bar at the bottom is held to the same by name, so nothing later in styles.css brings a flash back
// there: no tap highlight, no ring on a tapped tab, no press tint, and the chosen tab's tint lands at once instead of
// fading in and out under the finger. The keyboard's ring is untouched.
export const tabbarTap = '.tabbar button, .tabbar .menu summary'

export const tapFocusCss = [
  'html { -webkit-tap-highlight-color: transparent; }',
  ':focus:not(:focus-visible) { outline: none; }',
  `${tabbarTap} { -webkit-tap-highlight-color: transparent; transition: none; }`,
  '.tabbar button:focus:not(:focus-visible), .tabbar .menu summary:focus:not(:focus-visible) { outline: none; box-shadow: none; }',
  '.tabbar button:not(.active):active, .tabbar .menu summary:active { background: transparent; }',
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
