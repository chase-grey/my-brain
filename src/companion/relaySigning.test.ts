import { describe, expect, it } from 'vitest'
import { askPairing, deviceSigner, notePaired, pairedKey, pairingDone, sealed, shownCode, type KeyKeep } from './relaySigning'
import type { RelayFiles } from './phoneRelay'

function keep(): KeyKeep & { saved: number } {
  let kept: CryptoKeyPair | undefined
  const self = { saved: 0, read: async () => kept, save: async (pair: CryptoKeyPair) => { kept = pair; self.saved += 1 } }
  return self
}

function drive(files: Record<string, unknown> = {}) {
  const relay: RelayFiles = {
    readJson: async <T>(path: string) => files[path] as T | undefined,
    writeJson: async (path, value) => { files[path] = value },
  }
  return { relay, files }
}

function memory() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

const fromUrl = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))

describe('who a message to the work pc is from', () => {
  it('signs a message with a key whose private half cannot be read out', async () => {
    const kept = keep()
    const signer = deviceSigner(kept)
    const left = await sealed(signer, { id: 'a1', text: 'what is due — café' })
    const pair = await kept.read()
    expect(pair?.privateKey.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('jwk', pair!.privateKey)).rejects.toThrow()

    const { x, y, id } = await signer.name()
    expect(left).toMatchObject({ v: 1, key: id })
    const open = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const fits = (body: string) => crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, open, Uint8Array.from(atob(left.sig), (char) => char.charCodeAt(0)), new TextEncoder().encode(body))
    expect(await fits(left.body)).toBe(true)
    expect(await fits(left.body.replace('due', 'secret'))).toBe(false)
  })

  it('names a key by its public half, so the name and the six digits cannot be claimed for another key', async () => {
    const signer = deviceSigner(keep())
    const { id, code, x, y } = await signer.name()
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([4, ...fromUrl(x), ...fromUrl(y)])))
    expect(id).toBe([...hash.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join(''))
    expect(code).toMatch(/^\d{6}$/)
    expect(shownCode('048213')).toBe('048 213')
    expect((await deviceSigner(keep()).name()).id).not.toBe(id)
  })

  it('keeps one key for the device', async () => {
    const kept = keep()
    const first = await deviceSigner(kept).name()
    expect((await deviceSigner(kept).name()).id).toBe(first.id)
    expect(kept.saved).toBe(1)
  })

  it('asks to be let in with the public half only, and is in once the pc says so', async () => {
    const signer = deviceSigner(keep())
    const { id, x, y } = await signer.name()
    const { relay, files } = drive()
    await askPairing(relay, signer, new Date('2026-12-10T15:00:00.000Z'))
    expect(files).toEqual({ [`relay/in/pair_${id}.json`]: { x, y, at: '2026-12-10T15:00:00.000Z' } })
    expect(await pairingDone(relay, signer)).toBe(false)
    files[`relay/out/pair_${id}.json`] = { paired: true }
    expect(await pairingDone(relay, signer)).toBe(true)
  })

  it('remembers which key the pc let in, and forgets it when the pc turns it away', () => {
    const store = memory()
    expect(pairedKey(store)).toBeUndefined()
    notePaired('abc', store)
    expect(pairedKey(store)).toBe('abc')
    notePaired(undefined, store)
    expect(pairedKey(store)).toBeUndefined()
  })
})
