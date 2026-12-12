import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { followAppLinks, followBackButton, isNativeApp } from './native/platform'
import { followReminderTaps } from './native/reminders'
import { APP_COMMIT, watchForUpdates } from './appUpdate'
import { shellUpdates } from './native/update'
import { applyAccent, loadAccent } from './accent'
import { holdPlace, isSignInResponse, signInArrival, takeSignInResponse } from './signInReturn'
import { answerShape, noteSignIn } from './signInLog'
import { noteDevice, watchForErrors } from './deviceLog'
import { markedWorkPc, workPcCopy } from './site'
import { quietTaps } from './tapFocus'

// The android shell adds ?back= to an answer that arrives at the address the webview is already on, so that it
// loads as a page of its own (ReturnPlugin.java). It is taken off before anything reads the address.
if (/^\?back=\d+$/.test(window.location.search)) history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)

// Microsoft sends the sign-in popup, and the hidden frame that renews a sign-in, back to this page with the result in the url.
const arrival = signInArrival(isSignInResponse(), window.parent !== window || Boolean(window.opener), isNativeApp())
// A page that arrives with microsoft's answer, or inside a frame, is part of a sign-in: the log says how it was taken.
if (arrival !== 'none' || window.parent !== window) {
  noteSignIn('page', { arrival, framed: window.parent !== window, opener: Boolean(window.opener), native: isNativeApp(), answer: answerShape(window.location.hash, window.location.search) })
}
// The published copy on the work pc is the wrong copy: it hands over to the local one, which opens in work.
const local = isNativeApp() ? undefined : workPcCopy(window.location.href, markedWorkPc(window.location.hash, localStorage), arrival !== 'none' || window.parent !== window)
if (local) {
  window.location.replace(local)
} else if (arrival === 'pass') {
  // msal 5 no longer reads the popup or frame from the opener: this page has to hand the result back itself. Without it a renewal waits until it times out.
  void import('@azure/msal-browser/redirect-bridge').then((bridge) => bridge.broadcastResponseToMainFrame())
} else {
  // The android shell signs in by sending the whole page to microsoft, and the app finishes that sign-in itself as it starts.
  if (arrival === 'keep') {
    takeSignInResponse()
    holdPlace()
  }
  startApp()
}

function startApp(): void {
  watchForErrors()
  noteDevice('app', 'opened', { build: APP_COMMIT, through: isNativeApp() ? 'phone' : 'browser' })

  // Before the first paint, so the app never opens in a color that is about to change.
  applyAccent(loadAccent())
  // No flash on a tap anywhere; the keyboard keeps its ring.
  quietTaps()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

  void followAppLinks()
  void followBackButton()
  void followReminderTaps()

  // The android shell carries its own copy of the app, so it looks at the release its builds are published to instead of a page.
  if (import.meta.env.PROD) watchForUpdates(isNativeApp() ? shellUpdates(APP_COMMIT) : undefined)

  // The android shell serves the app itself and intercepts fetches, so a service worker would only get in the way.
  if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp()) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
      }).catch(() => {
        // Offline support is progressive enhancement.
      })
    })
  }
}
