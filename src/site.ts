// Where this copy of the app is served from. The work pc cannot reach github pages, so there the apps are
// served side by side from localhost, under the same paths (scripts/local-apps.mjs in my-brain).

const PAGES = 'https://chase-grey.github.io'

/** Where microsoft sends a sign-in back to. A localhost copy is registered only by its root, whatever the port. */
export function signInReturnUrl(origin: string = window.location.origin, base: string = import.meta.env.BASE_URL): string {
  return new URL(origin).hostname === 'localhost' ? `${origin}/` : `${origin}${base}`
}

/** A link to one of the other apps, pointed at the copy served beside this one when this is not the published site. */
export function besideThisApp(url: string, origin: string = typeof window === 'undefined' ? PAGES : window.location.origin, base: string = import.meta.env.BASE_URL): string {
  if (base === '/' || origin === PAGES || !url.startsWith(`${PAGES}/`)) return url
  return `${origin}${url.slice(PAGES.length)}`
}

/**
 * Whether this is the copy served on the work pc. Only that copy is plain http on localhost: the published site
 * is github's, and the android shell serves its page from https://localhost.
 */
export function onWorkPc(origin: string = typeof window === 'undefined' ? PAGES : window.location.origin): boolean {
  const url = new URL(origin)
  return url.protocol === 'http:' && url.hostname === 'localhost'
}

/**
 * The space the app opens in. The work pc opens in work, every time; everywhere else opens in personal. A message
 * handed over from my-mail is personal wherever it is opened, and a device with no work space has only personal.
 */
export function openingSpace(hasWork: boolean, handedOver: boolean, workPc: boolean = onWorkPc()): 'personal' | 'work' {
  return hasWork && workPc && !handedOver ? 'work' : 'personal'
}

const LOCAL = 'http://localhost:5270'
const WORK_PC_KEY = 'mybrain.workPc'

/**
 * The published copy cannot tell it is on the work pc, and the bridge will not answer it, so there it is told once:
 * opening it with #workpc marks the browser, and #notworkpc takes the mark off. Returns whether it is marked.
 */
export function markedWorkPc(hash: string, kept: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): boolean {
  try {
    if (hash === '#workpc') kept.setItem(WORK_PC_KEY, '1')
    if (hash === '#notworkpc') kept.removeItem(WORK_PC_KEY)
    return kept.getItem(WORK_PC_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Where the published copy sends itself on a browser marked as the work pc: the local copy, on the same screen.
 * That copy opens in work and reaches the bridge. Undefined everywhere else, and for a page that is part of a
 * sign-in, which has to finish where it started.
 */
export function workPcCopy(href: string, marked: boolean, signingIn = false): string | undefined {
  const url = new URL(href)
  if (!marked || signingIn || url.origin !== PAGES) return undefined
  const hash = url.hash === '#workpc' ? '' : url.hash
  return `${LOCAL}${url.pathname}${hash}`
}

const SIGN_IN_KEY ='msal.cache.encryption'

/**
 * Keeps the sign-in when the browser is closed. msal locks what it saves with a key held in a cookie that ends
 * with the browser, so every restart came back signed out. This gives that cookie a life, renewed on each open.
 */
export function keepSignIn(jar: { cookie: string } = document, days = 90): void {
  const kept = jar.cookie.split('; ').find((entry) => entry.startsWith(`${SIGN_IN_KEY}=`))
  if (kept) jar.cookie = `${kept};path=/;SameSite=None;Secure;max-age=${days * 24 * 60 * 60}`
}
