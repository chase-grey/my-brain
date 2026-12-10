import { expect, test, vi } from 'vitest'
import { GraphClient } from './graphClient'
import { WorkMicrosoftAuth, WorkRelayFiles, WorkSignInNeeded, sealedKeep, workOneDriveScope, type FormPost, type TokenKeep } from './workMicrosoftAuth'

// The sign-in log writes its lines here.
const lines = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (key: string) => lines.get(key) ?? null, setItem: (key: string, value: string) => { lines.set(key, value) }, removeItem: (key: string) => { lines.delete(key) } })

const config = { clientId: 'made-up-app', tenant: 'made-up-directory' }

function memoryKeep(start?: string): TokenKeep & { kept?: string } {
  const keep = {
    kept: start,
    has: () => Boolean(keep.kept),
    read: async () => keep.kept,
    save: async (token: string) => { keep.kept = token },
    clear: () => { keep.kept = undefined },
  }
  return keep
}

/** Microsoft, answering each request with the next thing on the list. */
function microsoft(answers: { status: number; body: Record<string, unknown> }[]) {
  const asked: { url: string; fields: Record<string, string> }[] = []
  const post: FormPost = async (url, fields) => {
    asked.push({ url, fields })
    return answers.shift() ?? { status: 500, body: {} }
  }
  return { post, asked }
}

const code = { status: 200, body: { user_code: 'ABCD1234', device_code: 'device', verification_uri: 'https://login.microsoft.com/device', interval: 5, expires_in: 900 } }
const pending = { status: 400, body: { error: 'authorization_pending' } }
const granted = (access = 'access-1', refresh: string | undefined = 'refresh-1') => ({ status: 200, body: { access_token: access, refresh_token: refresh, expires_in: 3600 } })

test('the sign-in is a code typed at microsoft, waited for until it is done', async () => {
  const { post, asked } = microsoft([code, pending, { status: 400, body: { error: 'slow_down' } }, granted()])
  const keep = memoryKeep()
  const waits: number[] = []
  const auth = new WorkMicrosoftAuth(config, post, keep, () => 0, async (ms) => { waits.push(ms) })
  expect(auth.connected()).toBe(false)
  const asking = await auth.askCode()
  expect(asking).toMatchObject({ userCode: 'ABCD1234', uri: 'https://login.microsoft.com/device' })
  await auth.finish(asking)
  expect(waits).toEqual([5000, 5000, 10000])
  expect(auth.connected()).toBe(true)
  expect(keep.kept).toBe('refresh-1')
  expect(asked[0].url).toBe('https://login.microsoftonline.com/made-up-directory/oauth2/v2.0/devicecode')
  // Signed in, the first message needs nothing more from microsoft.
  expect(await auth.accessToken()).toBe('access-1')
  expect(asked).toHaveLength(4)
})

test('it asks for files and nothing else', async () => {
  const { post, asked } = microsoft([code, granted(), granted('access-2', 'refresh-2')])
  let now = 0
  const auth = new WorkMicrosoftAuth(config, post, memoryKeep(), () => now, async () => {})
  await auth.finish(await auth.askCode())
  now = 2 * 3600 * 1000
  await auth.accessToken()
  expect(workOneDriveScope).toBe('Files.ReadWrite')
  expect(asked.map((request) => request.fields.scope).filter(Boolean)).toEqual(['Files.ReadWrite offline_access', 'Files.ReadWrite'])
})

test('a refused or run out code is a failed connect and keeps nothing', async () => {
  const refused = microsoft([code, { status: 400, body: { error: 'authorization_declined' } }])
  const keep = memoryKeep()
  const auth = new WorkMicrosoftAuth(config, refused.post, keep, () => 0, async () => {})
  await expect(auth.finish(await auth.askCode())).rejects.toThrow('refused')
  expect(keep.kept).toBeUndefined()

  let now = 0
  const slow = microsoft([code, pending, pending])
  const late = new WorkMicrosoftAuth(config, slow.post, memoryKeep(), () => now, async () => { now += 600_000 })
  await expect(late.finish(await late.askCode())).rejects.toThrow('ran out')
})

test('a kept sign-in is renewed quietly, once at a time, and what microsoft hands back is kept', async () => {
  const { post, asked } = microsoft([granted('access-2', 'refresh-2')])
  const keep = memoryKeep('refresh-1')
  const auth = new WorkMicrosoftAuth(config, post, keep, () => 0, async () => {})
  expect(await Promise.all([auth.accessToken(), auth.accessToken()])).toEqual(['access-2', 'access-2'])
  expect(asked).toHaveLength(1)
  expect(asked[0].fields).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' })
  expect(keep.kept).toBe('refresh-2')
})

test('a sign-in microsoft has ended is dropped and asked for again; a bad connection is not', async () => {
  const ended = microsoft([{ status: 400, body: { error: 'invalid_grant' } }])
  const keep = memoryKeep('refresh-1')
  await expect(new WorkMicrosoftAuth(config, ended.post, keep, () => 0).accessToken()).rejects.toBeInstanceOf(WorkSignInNeeded)
  expect(keep.kept).toBeUndefined()
  // What went wrong is written down, without anything that was kept.
  expect(lines.get([...lines.keys()][0])).toContain('work token failed invalid_grant')
  expect([...lines.values()].join()).not.toContain('refresh-1')

  const down = microsoft([{ status: 503, body: {} }])
  const still = memoryKeep('refresh-1')
  const failure = await new WorkMicrosoftAuth(config, down.post, still, () => 0).accessToken().catch((error: unknown) => error)
  expect(failure).toBeInstanceOf(Error)
  expect(failure).not.toBeInstanceOf(WorkSignInNeeded)
  expect(still.kept).toBe('refresh-1')

  await expect(new WorkMicrosoftAuth(config, microsoft([]).post, memoryKeep(), () => 0).accessToken()).rejects.toBeInstanceOf(WorkSignInNeeded)
})

/** OneDrive, as a map of what was written, that can refuse to make folders on its own. */
function drive(makesFolders = true) {
  const files = new Map<string, string>()
  const folders = new Set<string>()
  const calls: string[] = []
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = decodeURIComponent(String(input).replace('https://graph.microsoft.com/v1.0', ''))
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    if (method === 'POST') {
      const above = path === '/me/drive/root/children' ? '' : `${path.slice('/me/drive/root:/'.length, -':/children'.length)}/`
      folders.add(`${above}${(JSON.parse(String(init?.body)) as { name: string }).name}`)
      return new Response('{}', { status: 201 })
    }
    const file = path.slice('/me/drive/root:/'.length, -':/content'.length)
    if (method === 'PUT') {
      if (!makesFolders && !folders.has(file.slice(0, file.lastIndexOf('/')))) return new Response('{}', { status: 404 })
      files.set(file, String(init?.body))
      return new Response('{}', { status: 201 })
    }
    return files.has(file) ? new Response(files.get(file)) : new Response('{}', { status: 404 })
  }) as typeof fetch
  return { files, folders, calls, relay: new WorkRelayFiles(new GraphClient(async () => 'access', fetcher)) }
}

test('the relay is written and read in its own folder', async () => {
  const { files, relay } = drive()
  await relay.writeJson('relay/in/20261208T140000000Z_relay-1.json', { text: 'made-up words' })
  expect([...files.keys()]).toEqual(['Apps/my brain work/relay/in/20261208T140000000Z_relay-1.json'])
  expect(await relay.readJson('relay/in/20261208T140000000Z_relay-1.json')).toEqual({ text: 'made-up words' })
  expect(await relay.readJson('relay/out/20261208T140000000Z_relay-1.json')).toBeUndefined()
})

test('nothing outside the relay folder is reached, whatever is asked for', async () => {
  const { calls, relay } = drive()
  for (const path of ['settings.json', 'relay/in/../../Documents/plan.docx', '../relay/in/a.json', 'relay/elsewhere/a.json', 'relay/in/deeper/a.json', '/relay/in/a.json', 'relay/in/']) {
    await expect(relay.readJson(path)).rejects.toThrow('outside the relay folder')
    await expect(relay.writeJson(path, {})).rejects.toThrow('outside the relay folder')
  }
  expect(calls).toEqual([])
})

test('a drive that will not make folders by itself is given them', async () => {
  const { files, folders, relay } = drive(false)
  await relay.writeJson('relay/in/a.json', { text: 'made-up words' })
  expect([...folders]).toEqual(['Apps', 'Apps/my brain work', 'Apps/my brain work/relay', 'Apps/my brain work/relay/in'])
  expect(files.has('Apps/my brain work/relay/in/a.json')).toBe(true)
})

test('what is kept on the device is sealed, never the sign-in as it came', async () => {
  if (typeof indexedDB === 'undefined') return
  const kept = new Map<string, string>()
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) }, removeItem: (key: string) => { kept.delete(key) } }
  const keep = sealedKeep(store)
  expect(keep.has()).toBe(false)
  await keep.save('made-up-sign-in')
  expect(keep.has()).toBe(true)
  expect([...kept.values()].join()).not.toContain('made-up-sign-in')
  expect(await keep.read()).toBe('made-up-sign-in')
  keep.clear()
  expect(await keep.read()).toBeUndefined()
})

test('a request that does not get through while the code is being typed is asked again, not a failed connect', async () => {
  // The code is typed in the phone's browser, so the app has been away: the first request back often goes nowhere.
  const answers: (Record<string, unknown> | 'lost' | 'empty')[] = [code.body, { error: 'authorization_pending' }, 'lost', 'empty', 'lost', granted().body]
  const post: FormPost = async () => {
    const next = answers.shift()
    if (next === 'lost') throw new Error('unexpected end of stream')
    if (next === 'empty' || !next) return { status: 502, body: {} }
    return { status: next.error ? 400 : 200, body: next }
  }
  const keep = memoryKeep()
  const auth = new WorkMicrosoftAuth(config, post, keep, () => 0, async () => {})
  await auth.finish(await auth.askCode())
  expect(keep.kept).toBe('refresh-1')
  expect(await auth.accessToken()).toBe('access-1')
  expect([...lines.values()].join()).toContain('work answer not reached')
})

test('asking for the code, and a quiet renewal, are tried once more when the request goes nowhere', async () => {
  let lost = 1
  const { post: answer, asked } = microsoft([code, granted('access-2', 'refresh-2')])
  const post: FormPost = async (url, fields) => {
    if (lost > 0) { lost -= 1; throw new Error('connection reset') }
    return await answer(url, fields)
  }
  const keep = memoryKeep('refresh-1')
  const auth = new WorkMicrosoftAuth(config, post, keep, () => 0, async () => {})
  expect((await auth.askCode()).userCode).toBe('ABCD1234')
  lost = 1
  expect(await auth.accessToken()).toBe('access-2')
  expect(asked).toHaveLength(2)
  // Twice in a row is no connection: the kept sign-in stays, and nothing asks for the code again.
  lost = 2
  const later = new WorkMicrosoftAuth(config, post, keep, () => 0, async () => {})
  const failure = await later.accessToken().catch((error: unknown) => error)
  expect(failure).not.toBeInstanceOf(WorkSignInNeeded)
  expect(keep.kept).toBe('refresh-2')
})

test('a sign-in the device cannot seal still connects, and is held only while the app is open', async () => {
  const { post, asked } = microsoft([code, granted('access-1', 'refresh-1'), granted('access-2', 'refresh-2')])
  let now = 0
  const keep: TokenKeep = { has: () => false, read: async () => undefined, save: async () => { throw new Error('no key store') }, clear: () => {} }
  const auth = new WorkMicrosoftAuth(config, post, keep, () => now, async () => {})
  await auth.finish(await auth.askCode())
  expect(auth.connected()).toBe(true)
  now = 2 * 3600 * 1000
  expect(await auth.accessToken()).toBe('access-2')
  expect(asked[2].fields.refresh_token).toBe('refresh-1')
  expect([...lines.values()].join()).toContain('work sign in not kept')
  expect([...lines.values()].join()).not.toContain('refresh-1')
  // Nothing was written down, so a new opening of the app starts signed out.
  expect(new WorkMicrosoftAuth(config, post, keep, () => now).connected()).toBe(false)
})
