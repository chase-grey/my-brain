import { CapacitorHttp } from '@capacitor/core'
import { isNativeApp } from '../native/platform'
import { errorWords, noteSignIn } from '../signInLog'
import { GraphClient, GraphError } from './graphClient'

/**
 * The work account, for one thing only: the folder on work OneDrive that carries the phone's work chat to the work
 * pc and the answers back (src/companion/phoneRelay.ts). It signs in the way the Transcribe app does: with a code
 * typed at microsoft, on the registration the company already approved for its own office tools, so nothing has to
 * be registered or consented to. That registration hands out the whole of OneDrive's files, so the narrowing is
 * done here: `WorkRelayFiles` reaches the relay folder and nothing else.
 */
export const workOneDriveScope = 'Files.ReadWrite'

/** Where the relay lives on work OneDrive. The bridge reads the same folder from the pc's synced copy. */
export const workFolder = 'Apps/my brain work'

export type WorkSignIn = { clientId: string; tenant: string }

/**
 * The registration and the directory, when this build has them and this is the phone app. Microsoft takes a code
 * sign-in only from a program, not from a page, so a browser is not offered it.
 */
export function configuredWorkSignIn(): WorkSignIn | undefined {
  const clientId = import.meta.env.VITE_WORK_MICROSOFT_CLIENT_ID?.trim()
  const tenant = import.meta.env.VITE_WORK_MICROSOFT_TENANT?.trim()
  return clientId && tenant && isNativeApp() ? { clientId, tenant } : undefined
}

/** The sign-in is missing or has run out, and only the connect button brings it back. */
export class WorkSignInNeeded extends Error {
  constructor(message = 'connect work onedrive first') {
    super(message)
    this.name = 'WorkSignInNeeded'
  }
}

/** The code microsoft is waiting for, and where it is typed. */
export type WorkCode = { userCode: string; uri: string; deviceCode: string; intervalMs: number; expiresAt: number }

type Answer = { status: number; body: Record<string, unknown> }
export type FormPost = (url: string, fields: Record<string, string>) => Promise<Answer>

/** Where the sign-in is kept between openings of the app. */
export type TokenKeep = {
  has(): boolean
  read(): Promise<string | undefined>
  save(token: string): Promise<void>
  clear(): void
}

function parsed(data: unknown): Record<string, unknown> {
  if (data && typeof data === 'object') return data as Record<string, unknown>
  try {
    const value: unknown = JSON.parse(String(data))
    return value && typeof value === 'object' ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

/**
 * Through the shell, not the page: microsoft's sign-in addresses do not answer a page from another site. The shell
 * waits for ever unless it is told how long, so it is told.
 */
const nativePost: FormPost = async (url, fields) => {
  const response = await CapacitorHttp.post({ url, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: fields, connectTimeout: 30000, readTimeout: 30000 })
  return { status: response.status, body: parsed(response.data) }
}

const KEEP_KEY = 'work.signIn'
const KEY_DATABASE = 'my-brain-work-sign-in'

function sealingKey(): Promise<CryptoKey> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(KEY_DATABASE, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore('keys') }
    open.onerror = () => reject(open.error ?? new Error('could not open the key store'))
    open.onsuccess = () => {
      const database = open.result
      const read = database.transaction('keys').objectStore('keys').get('seal')
      read.onerror = () => reject(read.error ?? new Error('could not read the key'))
      read.onsuccess = () => {
        if (read.result) return resolve(read.result as CryptoKey)
        // The key cannot be read out of the browser, only used by it.
        crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']).then((key) => {
          const write = database.transaction('keys', 'readwrite').objectStore('keys').put(key, 'seal')
          write.onerror = () => reject(write.error ?? new Error('could not keep the key'))
          write.onsuccess = () => resolve(key)
        }, reject)
      }
    }
  })
}

const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const toBytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

/** The sign-in is never kept as it came: it is sealed with a key that stays inside the browser. */
export function sealedKeep(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage): TokenKeep {
  return {
    has: () => Boolean(store.getItem(KEEP_KEY)),
    async read() {
      const kept = store.getItem(KEEP_KEY)
      if (!kept) return undefined
      try {
        const bytes = toBytes(kept)
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await sealingKey(), bytes.slice(12))
        return new TextDecoder().decode(plain)
      } catch {
        // Sealed with a key that is gone: the same as not signed in.
        store.removeItem(KEEP_KEY)
        return undefined
      }
    },
    async save(token) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(), new TextEncoder().encode(token)))
      const bytes = new Uint8Array(iv.length + sealed.length)
      bytes.set(iv)
      bytes.set(sealed, iv.length)
      store.setItem(KEEP_KEY, toText(bytes))
    },
    clear: () => store.removeItem(KEEP_KEY),
  }
}

/** Microsoft's own words for a sign-in that has to be done again. */
const signInOver = new Set(['invalid_grant', 'interaction_required', 'login_required', 'consent_required', 'expired_token'])

/** What microsoft said, by its code and reason. Never a token. */
function refusal(body: Record<string, unknown>, status: number): string {
  const reason = typeof body.error_description === 'string' ? body.error_description.split('\n')[0].slice(0, 200) : ''
  return [typeof body.error === 'string' ? body.error : `status ${status}`, reason].filter(Boolean).join(' · ')
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })

export class WorkMicrosoftAuth {
  private access?: { token: string; until: number }
  private renewing?: Promise<string>
  /** A sign-in the device could not seal, held for as long as the app stays open and never written down. */
  private unkept?: string

  constructor(
    private readonly config: WorkSignIn,
    private readonly post: FormPost = nativePost,
    private readonly keep: TokenKeep = sealedKeep(),
    private readonly now: () => number = () => Date.now(),
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  private address(end: 'devicecode' | 'token'): string {
    return `https://login.microsoftonline.com/${encodeURIComponent(this.config.tenant)}/oauth2/v2.0/${end}`
  }

  /** Whether a sign-in is kept on this device. Whether microsoft still honours it shows at the next message. */
  connected(): boolean {
    return this.keep.has() || Boolean(this.unkept)
  }

  /**
   * A request that never reached microsoft is made once more. The code is typed in the phone's browser, so the app
   * has been away, and the first request after that is often sent down a connection that has since closed.
   */
  private async reach(end: 'devicecode' | 'token', fields: Record<string, string>): Promise<Answer> {
    try {
      return await this.post(this.address(end), fields)
    } catch (error) {
      noteSignIn('work request failed, asked again', errorWords(error))
      return await this.post(this.address(end), fields)
    }
  }

  async askCode(): Promise<WorkCode> {
    noteSignIn('work code asked')
    const { status, body } = await this.reach('devicecode', { client_id: this.config.clientId, scope: `${workOneDriveScope} offline_access` }).catch((error: unknown) => {
      noteSignIn('work code not asked', errorWords(error))
      throw error
    })
    const [userCode, deviceCode, uri] = [text(body.user_code), text(body.device_code), text(body.verification_uri)]
    if (status >= 300 || !userCode || !deviceCode || !uri) {
      noteSignIn('work code refused', refusal(body, status))
      throw new Error('microsoft gave no code')
    }
    return { userCode, deviceCode, uri, intervalMs: Math.max(1, Number(body.interval) || 5) * 1000, expiresAt: this.now() + (Number(body.expires_in) || 900) * 1000 }
  }

  /**
   * Waits for the code to be typed at microsoft, for as long as the code lasts. Only microsoft saying no ends the
   * wait early: a request that did not get through, or an answer that says nothing, is asked again at the next turn.
   */
  async finish(code: WorkCode): Promise<void> {
    let intervalMs = code.intervalMs
    let missed = 0
    while (this.now() < code.expiresAt) {
      await this.wait(intervalMs)
      let answer: Answer
      try {
        answer = await this.post(this.address('token'), {
          client_id: this.config.clientId,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: code.deviceCode,
        })
      } catch (error) {
        // Written down the first time and every tenth, so a long wait with no connection does not fill the log.
        if (missed % 10 === 0) noteSignIn('work answer not reached', errorWords(error))
        missed += 1
        continue
      }
      const { status, body } = answer
      if (status < 300 && text(body.access_token)) {
        if (!text(body.refresh_token)) {
          noteSignIn('work sign in failed', 'nothing to keep')
          throw new Error('microsoft gave nothing to keep')
        }
        await this.took(body)
        noteSignIn('work signed in')
        return
      }
      if (body.error === 'authorization_pending') continue
      if (body.error === 'slow_down') { intervalMs += 5000; continue }
      if (!text(body.error)) {
        if (missed % 10 === 0) noteSignIn('work answer said nothing', `status ${status}`)
        missed += 1
        continue
      }
      noteSignIn('work sign in failed', refusal(body, status))
      throw new Error('microsoft refused the sign-in')
    }
    noteSignIn('work sign in failed', 'the code ran out')
    throw new Error('the code ran out')
  }

  private async took(body: Record<string, unknown>): Promise<string> {
    const token = text(body.access_token)
    // Renewed two minutes early, so a message never goes out on a token about to end.
    this.access = { token, until: this.now() + Math.max(0, (Number(body.expires_in) || 3600) - 120) * 1000 }
    const refresh = text(body.refresh_token)
    if (refresh) {
      try {
        await this.keep.save(refresh)
        this.unkept = undefined
      } catch (error) {
        // Microsoft said yes and the code is spent. The sign-in stands until the app closes, and is asked for again after.
        this.unkept = refresh
        noteSignIn('work sign in not kept', errorWords(error))
      }
    }
    return token
  }

  /** Quietly. A sign-in that has run out is renewed only from the connect button, never under a message being sent. */
  async accessToken(): Promise<string> {
    if (this.access && this.now() < this.access.until) return this.access.token
    // One renewal at a time: microsoft changes what is kept with each one.
    this.renewing ??= this.renew().finally(() => { this.renewing = undefined })
    return await this.renewing
  }

  private async renew(): Promise<string> {
    const kept = this.unkept ?? await this.keep.read()
    if (!kept) throw new WorkSignInNeeded()
    const { status, body } = await this.reach('token', { client_id: this.config.clientId, grant_type: 'refresh_token', refresh_token: kept, scope: workOneDriveScope })
    if (status < 300 && text(body.access_token)) return await this.took(body)
    noteSignIn('work token failed', refusal(body, status))
    if (signInOver.has(text(body.error))) {
      this.disconnect()
      throw new WorkSignInNeeded('work onedrive needs connecting again')
    }
    throw new Error('could not reach microsoft')
  }

  disconnect(): void {
    this.access = undefined
    this.unkept = undefined
    this.keep.clear()
  }

  files(): WorkRelayFiles {
    return new WorkRelayFiles(new GraphClient(() => this.accessToken()))
  }
}

const segments = (path: string) => path.split('/').filter(Boolean).map(encodeURIComponent).join('/')

/**
 * The relay folder on work OneDrive, and nothing else there: the sign-in could reach every file, so every address is
 * built here and only for a file in `relay/in` or `relay/out`.
 */
export class WorkRelayFiles {
  constructor(private readonly graph: GraphClient) {}

  private address(path: string): string {
    if (!/^relay\/(in|out)\/[A-Za-z0-9_.-]+$/.test(path) || path.includes('..')) throw new Error('outside the relay folder')
    return `/me/drive/root:/${segments(`${workFolder}/${path}`)}:/content`
  }

  async readJson<T>(path: string): Promise<T | undefined> {
    try {
      return JSON.parse(await this.graph.requestText(this.address(path))) as T
    } catch (error) {
      if (error instanceof GraphError && error.status === 404) return undefined
      throw error
    }
  }

  async writeJson(path: string, value: unknown): Promise<void> {
    const address = this.address(path)
    const put = () => this.graph.request(address, { method: 'PUT', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: `${JSON.stringify(value, null, 2)}\n` })
    try {
      await put()
    } catch (error) {
      // A drive that will not make the folders on its own is given them, once.
      if (!(error instanceof GraphError) || error.status !== 404) throw error
      await this.makeFolders(`${workFolder}/${path}`.split('/').slice(0, -1))
      await put()
    }
  }

  private async makeFolders(names: string[]): Promise<void> {
    for (let depth = 0; depth < names.length; depth += 1) {
      const above = names.slice(0, depth).join('/')
      try {
        await this.graph.request(above ? `/me/drive/root:/${segments(above)}:/children` : '/me/drive/root/children', {
          method: 'POST',
          body: JSON.stringify({ name: names[depth], folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
        })
      } catch (error) {
        if (!(error instanceof GraphError) || error.status !== 409) throw error
      }
    }
  }
}

let started: WorkMicrosoftAuth | undefined

/** One sign-in for the page. */
export function workMicrosoftAuth(config: WorkSignIn): WorkMicrosoftAuth {
  started ??= new WorkMicrosoftAuth(config)
  return started
}
