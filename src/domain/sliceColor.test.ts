import { afterEach, expect, it, vi } from 'vitest'
import { SLICE_COLORS, hueOf, loadSliceColors, readSliceColors, saveSliceColors, wheelHue, withSliceColor } from './sliceColor'

afterEach(() => vi.unstubAllGlobals())

function memoryStorage(): Storage {
  const kept = new Map<string, string>()
  return {
    get length() { return kept.size },
    clear: () => kept.clear(),
    getItem: (key) => kept.get(key) ?? null,
    key: (index) => [...kept.keys()][index] ?? null,
    removeItem: (key) => { kept.delete(key) },
    setItem: (key, value) => { kept.set(key, String(value)) },
  }
}

it('offers only the wheel\'s own eight hues, so no new color enters the app', () => {
  expect(SLICE_COLORS.map((color) => color.value).sort()).toEqual(Object.values(wheelHue).sort())
})

it('wears a slice\'s own hue until another is picked', () => {
  expect(hueOf({}, 'body')).toBe(wheelHue.body)
  expect(hueOf({}, 'friends')).toBe(wheelHue.connection)
  const picked = withSliceColor({}, 'body', wheelHue.mind)
  expect(hueOf(picked, 'body')).toBe(wheelHue.mind)
  expect(hueOf(picked, 'mind')).toBe(wheelHue.mind)
})

it('gives connection\'s three its pick until one has its own', () => {
  const connection = withSliceColor({}, 'connection', wheelHue.money)
  expect(hueOf(connection, 'family')).toBe(wheelHue.money)
  const family = withSliceColor(connection, 'family', wheelHue.rest)
  expect(hueOf(family, 'family')).toBe(wheelHue.rest)
  expect(hueOf(family, 'romantic')).toBe(wheelHue.money)
})

it('keeps no pick for a slice\'s own hue or a color not offered', () => {
  const picked = withSliceColor({}, 'body', wheelHue.mind)
  expect(withSliceColor(picked, 'body', wheelHue.body)).toEqual({})
  expect(withSliceColor({}, 'body', '#ff0000')).toEqual({})
})

it('drops anything kept that is not a slice and a color offered', () => {
  expect(readSliceColors(JSON.stringify({ body: wheelHue.mind, friends: wheelHue.rest, nope: wheelHue.mind, mind: '#ff0000' }))).toEqual({ body: wheelHue.mind, friends: wheelHue.rest })
  expect(readSliceColors('not json')).toEqual({})
  expect(readSliceColors(null)).toEqual({})
})

it('keeps the picks on the device, so they are there after the app restarts', () => {
  vi.stubGlobal('localStorage', memoryStorage())
  saveSliceColors(withSliceColor({}, 'rest', wheelHue.purpose))
  expect(loadSliceColors()).toEqual({ rest: wheelHue.purpose })
})
