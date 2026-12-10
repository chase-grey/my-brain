import { describe, expect, it } from 'vitest'
import { besideThisApp, keepSignIn, markedWorkPc, onWorkPc, openingSpace, signInReturnUrl, workPcCopy } from './site'

describe('signInReturnUrl', () => {
  it('is the app itself on the published site', () => {
    expect(signInReturnUrl('https://chase-grey.github.io', '/my-brain/')).toBe('https://chase-grey.github.io/my-brain/')
  })

  it('is the root on localhost, wherever the app sits under it', () => {
    expect(signInReturnUrl('http://localhost:5270', '/my-brain/')).toBe('http://localhost:5270/')
    expect(signInReturnUrl('http://localhost:5173', '/')).toBe('http://localhost:5173/')
    expect(signInReturnUrl('https://localhost', '/')).toBe('https://localhost/')
  })
})

describe('besideThisApp', () => {
  const mail = 'https://chase-grey.github.io/my-mail/'

  it('leaves links alone on the published site', () => {
    expect(besideThisApp(mail, 'https://chase-grey.github.io', '/my-brain/')).toBe(mail)
  })

  it('points at the copy beside a local one', () => {
    expect(besideThisApp(mail, 'http://localhost:5270', '/my-brain/')).toBe('http://localhost:5270/my-mail/')
    expect(besideThisApp(`${mail}#chat`, 'http://localhost:5270', '/my-brain/')).toBe('http://localhost:5270/my-mail/#chat')
  })

  it('leaves links alone where the app is served alone: the dev server and the android shell', () => {
    expect(besideThisApp(mail, 'http://localhost:5173', '/')).toBe(mail)
    expect(besideThisApp(mail, 'https://localhost', '/')).toBe(mail)
  })

  it('leaves a link to anywhere else alone', () => {
    expect(besideThisApp('https://example.com/mail/', 'http://localhost:5270', '/my-brain/')).toBe('https://example.com/mail/')
    expect(besideThisApp('', 'http://localhost:5270', '/my-brain/')).toBe('')
  })
})

describe('keepSignIn', () => {
  it('gives the key to the saved sign-in a life past the browser closing', () => {
    const jar = { cookie: 'other=1; msal.cache.encryption=%7B%22id%22%3A%22a%22%7D' }
    keepSignIn(jar)
    expect(jar.cookie).toBe('msal.cache.encryption=%7B%22id%22%3A%22a%22%7D;path=/;SameSite=None;Secure;max-age=7776000')
  })

  it('writes nothing before there is a sign-in to keep', () => {
    const jar = { cookie: 'other=1' }
    keepSignIn(jar)
    expect(jar.cookie).toBe('other=1')
  })
})

describe('openingSpace', () => {
  it('knows the work pc by its plain http localhost copy', () => {
    expect(onWorkPc('http://localhost:5270')).toBe(true)
    expect(onWorkPc('https://chase-grey.github.io')).toBe(false)
    // The android shell serves its page from https://localhost, and the phone is not the work pc.
    expect(onWorkPc('https://localhost')).toBe(false)
  })

  it('opens in work on the work pc and in personal everywhere else', () => {
    expect(openingSpace(true, false, true)).toBe('work')
    expect(openingSpace(true, false, false)).toBe('personal')
  })

  it('opens a message handed over from my-mail in personal, on the work pc too', () => {
    expect(openingSpace(true, true, true)).toBe('personal')
  })

  it('stays in personal on a device with no work space', () => {
    expect(openingSpace(false, false, true)).toBe('personal')
  })
})

describe('the published copy on the work pc', () => {
  const jar = () => {
    const held = new Map<string, string>()
    return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => { held.set(key, value) }, removeItem: (key: string) => { held.delete(key) } }
  }
  const pages = 'https://chase-grey.github.io/my-brain/'

  it('is marked once, stays marked, and can be unmarked', () => {
    const kept = jar()
    expect(markedWorkPc('#today', kept)).toBe(false)
    expect(markedWorkPc('#workpc', kept)).toBe(true)
    expect(markedWorkPc('', kept)).toBe(true)
    expect(markedWorkPc('#notworkpc', kept)).toBe(false)
    expect(markedWorkPc('#today', kept)).toBe(false)
  })

  it('hands over to the local copy, on the same screen', () => {
    expect(workPcCopy(pages, true)).toBe('http://localhost:5270/my-brain/')
    expect(workPcCopy(`${pages}#tasks`, true)).toBe('http://localhost:5270/my-brain/#tasks')
    expect(workPcCopy(`${pages}#workpc`, true)).toBe('http://localhost:5270/my-brain/')
    // The copy it lands on is the one that opens in work.
    expect(onWorkPc(new URL(workPcCopy(pages, true)!).origin)).toBe(true)
  })

  it('stays put on a browser that is not marked', () => {
    expect(workPcCopy(pages, false)).toBeUndefined()
  })

  it('never moves the local copy, the dev server or the phone', () => {
    expect(workPcCopy('http://localhost:5270/my-brain/', true)).toBeUndefined()
    expect(workPcCopy('http://localhost:5174/', true)).toBeUndefined()
    expect(workPcCopy('https://localhost/', true)).toBeUndefined()
  })

  it('lets a sign-in finish where it started', () => {
    expect(workPcCopy(`${pages}#code=abc`, true, true)).toBeUndefined()
  })
})
