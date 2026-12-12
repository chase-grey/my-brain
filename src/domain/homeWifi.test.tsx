import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { defaultSettings } from '../settings'
import { WifiCard } from '../views/Whereabouts'
import { currentPlace, placeFromWifi, wifiList, withoutWifi, withWifi } from './whereabouts'

// Issue #45: several wifi networks can be home, each added and removed on its own, and any of them is home.

const homes = 'Maple House, Maple 5G, Cabin'
const work = 'Office Net'
const tuesdayNoon = new Date(2026, 10, 24, 12)
const on = (name: string) => ({ wifi: true, name, allowed: true })

describe('several home networks', () => {
  it('is home on any of them, in any case', () => {
    expect(placeFromWifi(on('Maple House'), homes, work)).toBe('home')
    expect(placeFromWifi(on('maple 5g'), homes, work)).toBe('home')
    expect(placeFromWifi(on('Cabin'), homes, work)).toBe('home')
    expect(placeFromWifi(on('Cafe'), homes, work)).toBe('out')
  })

  it('puts him at home for today and the at-home filter on any of them, even in office hours', () => {
    expect(currentPlace(undefined, on('Cabin'), homes, work, tuesdayNoon)).toBe('home')
    expect(currentPlace(undefined, on('Maple 5G'), homes, work, tuesdayNoon)).toBe('home')
  })

  it('lists each network once, as typed', () => {
    expect(wifiList(' Maple House ,, maple house, Cabin ')).toEqual(['Maple House', 'Cabin'])
    expect(wifiList('')).toEqual([])
  })

  it('adds a network beside the ones there, never over them, and not twice', () => {
    expect(withWifi('', 'Maple House')).toBe('Maple House')
    expect(withWifi('Maple House', 'Cabin')).toBe('Maple House, Cabin')
    expect(withWifi('Maple House, Cabin', 'cabin')).toBe('Maple House, Cabin')
    expect(withWifi('Maple House', '  ')).toBe('Maple House')
  })

  it('removes one network and leaves the rest', () => {
    expect(withoutWifi(homes, 'maple 5g')).toBe('Maple House, Cabin')
    expect(withoutWifi('Cabin', 'Cabin')).toBe('')
    expect(withoutWifi(homes, 'Elsewhere')).toBe(homes)
  })

  it('a network added and then removed is no longer home', () => {
    const added = withWifi('Maple House', 'Cabin')
    expect(placeFromWifi(on('Cabin'), added, work)).toBe('home')
    const removed = withoutWifi(added, 'Cabin')
    expect(placeFromWifi(on('Cabin'), removed, work)).toBe('out')
    expect(placeFromWifi(on('Maple House'), removed, work)).toBe('home')
  })

  it('settings list each home network with its own remove, and a box to add another', () => {
    const html = renderToStaticMarkup(<WifiCard settings={{ ...defaultSettings, homeWifi: homes, workWifi: work }} onSettings={() => {}} />)
    expect(html).toContain('aria-label="home wifi"')
    expect(html).toContain('>Maple House<')
    expect(html).toContain('>Maple 5G<')
    expect(html).toContain('>Cabin<')
    expect(html).toContain('aria-label="remove Maple 5G"')
    expect(html).toContain('aria-label="remove Office Net"')
    expect(html.match(/>remove</g)).toHaveLength(4)
    expect(html.match(/>add</g)).toHaveLength(2)
    expect(html).toContain('<span>home wifi</span>')
  })
})
