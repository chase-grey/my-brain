import type { RelayFiles } from './phoneRelay'

/**
 * Who a message on work OneDrive is from. Anything that can write to that folder could leave a file there, so the
 * work pc answers only a message signed by a phone it has let in.
 *
 * The phone makes a key that never leaves it and cannot be read out, and leaves the public half in the relay folder.
 * The chat on the work pc shows the six digits that half comes to, the phone shows the same six, and approving it
 * there is the only way in. Every message after that goes as its words in one string and the signature over them.
 * The bridge's half is work/bridge/phone-relay.ps1.
 */
export type RelayKeyName = { id: string; code: string; x: string; y: string }

export type RelaySigner = {
  /** The key by its own name, the six digits it is compared by, and its public half. */
  name(): Promise<RelayKeyName>
  sign(body: string): Promise<string>
}

/** A message as it is left on OneDrive: what was asked, as one string, and the signature over exactly those bytes. */
export type SignedRelay = { v: 1; key: string; body: string; sig: string }

/** Where the key is kept between openings of the app. */
export type KeyKeep = {
  read(): Promise<CryptoKeyPair | undefined>
  save(pair: CryptoKeyPair): Promise<void>
}

const KEY_DATABASE = 'my-brain-relay-key'

function indexedKeep(): KeyKeep {
  const store = (mode: IDBTransactionMode) => new Promise<IDBObjectStore>((resolve, reject) => {
    const open = indexedDB.open(KEY_DATABASE, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore('keys') }
    open.onerror = () => reject(open.error ?? new Error('could not open the key store'))
    open.onsuccess = () => resolve(open.result.transaction('keys', mode).objectStore('keys'))
  })
  const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onerror = () => reject(request.error ?? new Error('the key store failed'))
    request.onsuccess = () => resolve(request.result)
  })
  return {
    read: async () => await done((await store('readonly')).get('relay')) as CryptoKeyPair | undefined,
    save: async (pair) => { await done((await store('readwrite')).put(pair, 'relay')) },
  }
}

const hex = (bytes: Uint8Array) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

/** The six digits as they are shown, in two threes. */
export function shownCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`
}

/**
 * This device's key. It is made the first time it is needed, and the private half cannot be read out of the
 * browser, only used by it. A device that cannot keep one holds it while the app is open, and asks to be let in again
 * the next time.
 */
export function deviceSigner(keep: KeyKeep = indexedKeep(), subtle: SubtleCrypto = crypto.subtle): RelaySigner {
  let pair: Promise<CryptoKeyPair> | undefined
  let named: Promise<RelayKeyName> | undefined
  const key = () => pair ??= (async () => {
    const kept = await keep.read().catch(() => undefined)
    if (kept) return kept
    const made = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])
    await keep.save(made).catch(() => {})
    return made
  })()
  return {
    name: () => named ??= (async () => {
      const { publicKey } = await key()
      const hash = new Uint8Array(await subtle.digest('SHA-256', await subtle.exportKey('raw', publicKey)))
      const jwk = await subtle.exportKey('jwk', publicKey)
      const number = ((hash[8] << 24) | (hash[9] << 16) | (hash[10] << 8) | hash[11]) >>> 0
      return { id: hex(hash.slice(0, 8)), code: String(number % 1_000_000).padStart(6, '0'), x: jwk.x ?? '', y: jwk.y ?? '' }
    })(),
    async sign(body) {
      const { privateKey } = await key()
      return toText(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(body))))
    },
  }
}

let started: RelaySigner | undefined

/** One key for the page. */
export function relaySigner(): RelaySigner {
  started ??= deviceSigner()
  return started
}

export async function sealed(signer: RelaySigner, request: unknown): Promise<SignedRelay> {
  const body = JSON.stringify(request)
  return { v: 1, key: (await signer.name()).id, body, sig: await signer.sign(body) }
}

const pairFile = (id: string) => `pair_${id}.json`

/** Asks the work pc to let this phone in. Asking again changes nothing. */
export async function askPairing(files: RelayFiles, signer: RelaySigner, now = new Date()): Promise<void> {
  const { id, x, y } = await signer.name()
  await files.writeJson(`relay/in/${pairFile(id)}`, { x, y, at: now.toISOString() })
}

/** Whether the work pc has let this phone in. */
export async function pairingDone(files: RelayFiles, signer: RelaySigner): Promise<boolean> {
  const { id } = await signer.name()
  return (await files.readJson<{ paired?: boolean }>(`relay/out/${pairFile(id)}`))?.paired === true
}

const PAIRED_KEY = 'my-brain.work.relay.paired.v1'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The key the work pc was last known to have let in, so the phone does not ask about it at every opening. */
export function pairedKey(store: Store = localStorage): string | undefined {
  try { return store.getItem(PAIRED_KEY) ?? undefined } catch { return undefined }
}

export function notePaired(id: string | undefined, store: Store = localStorage): void {
  try {
    if (id) store.setItem(PAIRED_KEY, id)
    else store.removeItem(PAIRED_KEY)
  } catch {
    // Asked again next time.
  }
}
