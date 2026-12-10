/**
 * `npm run autofix` — one watcher per app, side by side: my-brain, my-mail and
 * workout-tracker. Each is that repo's own scripts/autofix.mjs, run in its own
 * checkout, so each keeps its own lock, worktree and logs. This file only starts
 * them, names their lines, and brings one back if it dies.
 *
 * A watcher that exits is restarted after a minute. One that keeps refusing to
 * start (a token that cannot write to that repo yet, a second watcher already on
 * that checkout) is tried every ten minutes from then on, so fixing the cause is
 * enough and nothing here needs restarting.
 *
 * A watcher whose own script changed is started again on it within two minutes
 * (see scripts/fixerReload.mjs), so a change to a fixer goes live without anyone
 * touching the play button. A fix it was in the middle of is run again from the
 * start: the watcher clears what a stopped one left behind when it comes up. A
 * script that does not parse is not loaded; the watcher stays on the one it has.
 * Only this file is not reloaded: a change here waits for the play button.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fixerSignature, shouldReload } from './fixerReload.mjs'

const projects = path.resolve(import.meta.dirname, '..', '..')
const apps = ['my-brain', 'my-mail', 'workout-tracker'].filter((app) => existsSync(path.join(projects, app, 'scripts', 'autofix.mjs')))
const RESTART_MS = 60_000
const SLOW_RESTART_MS = 10 * 60_000
// How many quick tries a watcher gets before it drops to the slow ones.
const QUICK_RESTARTS = 5
const RELOAD_CHECK_MS = Number(process.env.AUTOFIX_RELOAD_SEC || 60) * 1000
const children = new Map()
// For each app: the files its watcher loaded, what they looked like at the last
// look, and whether it is being stopped to load new ones.
const loaded = new Map()
const lastSeen = new Map()
const reloading = new Set()
const refused = new Map()
let stopping = false

// Each line carries the local date and time, so the log says when a run failed.
const stamp = () => {
  const t = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`
}

function start(app, restarts = 0) {
  const child = spawn(process.execPath, ['scripts/autofix.mjs'], { cwd: path.join(projects, app), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  children.set(app, child)
  loaded.set(app, fixerSignature(path.join(projects, app)))
  lastSeen.set(app, loaded.get(app))
  const started = Date.now()
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    let rest = ''
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) console.log(`${stamp()} [${app}] ${line.trimEnd()}`)
    })
    stream.on('end', () => { if (rest.trim()) console.log(`${stamp()} [${app}] ${rest.trimEnd()}`) })
  }
  child.on('close', (code) => {
    children.delete(app)
    if (stopping) return
    // Stopped by us to load its new script: straight back up, and not counted as a failure.
    if (reloading.delete(app)) {
      start(app, restarts)
      return
    }
    // A watcher that ran for an hour before it died gets a fresh count.
    const count = Date.now() - started > 60 * 60_000 ? 0 : restarts
    const slow = count >= QUICK_RESTARTS
    // Said once when it drops to the slow tries, not every ten minutes after.
    if (count <= QUICK_RESTARTS) console.log(`${stamp()} [${app}] stopped (exit ${code}); trying again ${slow ? 'every ten minutes' : 'in a minute'}.`)
    setTimeout(() => { if (!stopping) start(app, count + 1) }, slow ? SLOW_RESTART_MS : RESTART_MS)
  })
}

/** Start a watcher again when its script has changed and holds still. */
function reloadChanged() {
  for (const app of apps) {
    const child = children.get(app)
    if (!child || reloading.has(app)) continue
    const dir = path.join(projects, app)
    const now = fixerSignature(dir)
    const last = lastSeen.get(app)
    lastSeen.set(app, now)
    if (!shouldReload({ loaded: loaded.get(app), last, now })) continue
    // A script that would not start is left alone, and said once for that version of it.
    const check = spawnSync(process.execPath, ['--check', 'scripts/autofix.mjs'], { cwd: dir, encoding: 'utf8', windowsHide: true })
    if (check.status !== 0 || now.includes(':missing')) {
      if (refused.get(app) !== now) console.log(`${stamp()} [${app}] its script changed but does not parse or is missing a file; staying on the one it has.`)
      refused.set(app, now)
      continue
    }
    console.log(`${stamp()} [${app}] its script changed; starting it again on the new one.`)
    reloading.add(app)
    child.kill()
  }
}

function stop() {
  stopping = true
  for (const child of children.values()) child.kill()
  process.exit(0)
}
for (const signal of ['SIGINT', 'SIGTERM', ...(process.platform === 'win32' ? ['SIGBREAK'] : ['SIGHUP'])]) process.on(signal, stop)

console.log(`${stamp()} autofix: watching ${apps.join(', ')}.`)
for (const app of apps) start(app)
setInterval(reloadChanged, RELOAD_CHECK_MS)
