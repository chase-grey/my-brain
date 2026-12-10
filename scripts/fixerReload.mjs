/**
 * When a fixer's own script has changed under it.
 *
 * A fixer loads its script when it starts, so a change to it used to wait for
 * someone to stop and start the play button (Chase, 2026-12-10: "why can't you
 * do the last one yourself? make it so you can in the future"). Now
 * scripts/autofix-all.mjs looks at each app's fixer files once a minute and
 * starts that app's fixer again when they have changed. Split out so the
 * decision can be tested: autofix-all.mjs starts processes the moment it is
 * imported.
 */
import { statSync } from 'node:fs'
import path from 'node:path'

/** The files a fixer is made of. A new file it imports is added here. */
export const FIXER_FILES = ['autofix.mjs', 'parseAsk.mjs', 'quarterly.mjs']

/** What the files look like now: each one's size and time, or that it is missing. */
export function fixerSignature(appDir, stat = statSync) {
  return FIXER_FILES.map((name) => {
    try {
      const s = stat(path.join(appDir, 'scripts', name))
      return `${name}:${s.size}:${Math.round(s.mtimeMs)}`
    } catch {
      return `${name}:missing`
    }
  }).join('|')
}

/**
 * Whether to start the fixer again: its files differ from the ones it loaded,
 * and they have held still since the last look, so a change still being written
 * (two files copied one after the other) is not loaded half done.
 */
export function shouldReload({ loaded, last, now }) {
  return now !== loaded && now === last
}
