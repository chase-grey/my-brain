import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { buildNowPlan } from '../domain/personalNow'
import { ExtraTimeCard } from './ExtraTime'

const plan = { tasks: [], totalMin: 0, availableMin: 0 } as unknown as ReturnType<typeof buildNowPlan>
const card = (props: Partial<Parameters<typeof ExtraTimeCard>[0]> = {}) => renderToStaticMarkup(<ExtraTimeCard plan={plan} onMinutes={() => {}} weekPaid={false} floorToday={false} strategicTodayMin={0} onFloorNight={() => {}} onStrategic={() => {}} onToggle={() => {}} onOpen={() => {}} {...props} />)

it('is not drawn until he says he has extra time', () => {
  const html = card()
  expect(html).toContain('>i have extra time<')
  expect(html).not.toContain('<select')
  expect(html).not.toContain('time available')
})

const pressed = (html: string) => [...html.slice(0, html.indexOf('length-parts')).matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map((match) => match[1])
const chosen = (html: string, label: string) => new RegExp(`aria-label="${label}"[^>]*>.*?<option value="(\\d+)" selected`).exec(html)?.[1]

it('asks how much with 30m, 1h and 2h on one tap, then hours and minutes, and suggests nothing until one is picked', () => {
  const html = card({ startAsked: true })
  expect(html).not.toContain('type="range"')
  expect(html.indexOf('>30m<')).toBeGreaterThan(-1)
  expect(html.indexOf('>30m<')).toBeLessThan(html.indexOf('>1h<'))
  expect(html.indexOf('>1h<')).toBeLessThan(html.indexOf('>2h<'))
  expect(html.indexOf('>2h<')).toBeLessThan(html.indexOf('aria-label="hours"'))
  expect(html.indexOf('aria-label="hours"')).toBeLessThan(html.indexOf('aria-label="minutes"'))
  // Nothing starts picked.
  expect(pressed(html)).toEqual([])
  expect(chosen(html, 'hours')).toBe('0')
  expect(chosen(html, 'minutes')).toBe('0')
  expect(html).toContain('>time available<')
  expect(html).not.toContain('nothing fits')
  expect(html).not.toContain('light')
})

it('stays while a length stands, and says the length', () => {
  const html = card({ pickedMin: 24 * 60 })
  expect(html).toContain('time available · 24h')
  expect(chosen(html, 'hours')).toBe('24')
  expect(chosen(html, 'minutes')).toBe('0')
  expect(html).toContain('nothing fits this window')
  expect(html).toContain('>hide<')
})

it('never asks for an energy once a length is picked (issue #36)', () => {
  for (const html of [card({ pickedMin: 30 }), card({ pickedMin: 30, projects })]) {
    expect(html).not.toContain('energy')
    for (const label of ['>light<', '>focused<']) expect(html).not.toContain(label)
  }
})

const steps = [
  { id: 's1', projectId: 'p1', title: 'Sand the shelf', estimateMin: 20 },
  { id: 's2', projectId: 'p1', title: 'Paint the shelf', estimateMin: 60 },
  { id: 's3', projectId: 'p1', title: 'Hang the shelf', estimateMin: 10 },
]
const projects = [{ project: { id: 'p1', title: 'Shelf' }, steps }]

it('asks what to work on once a length is picked: general tasks or a project', () => {
  expect(card({ startAsked: true, projects })).not.toContain('work on')
  const html = card({ pickedMin: 30, projects })
  expect(html).toContain('>work on<')
  expect(html).toContain('>general tasks<')
  expect(html).toContain('>Shelf<')
  expect(html).toContain('nothing fits this window')
})

it('offers the steps of the picked project that fit, in its order', () => {
  const html = card({ pickedMin: 30, projects, workOn: 'p1' })
  expect(html).toContain('Sand the shelf')
  expect(html).toContain('Hang the shelf')
  expect(html).not.toContain('Paint the shelf')
  expect(html.indexOf('Sand the shelf')).toBeLessThan(html.indexOf('Hang the shelf'))
  expect(html).toContain('add to today')
  expect(html).not.toContain('nothing fits')
  expect(html).not.toContain('light')
})

it('lights the quick length that stands, and shows any length as its hours and minutes', () => {
  const hour = card({ pickedMin: 60 })
  expect(pressed(hour)).toEqual(['1h'])
  expect(chosen(hour, 'hours')).toBe('1')
  expect(chosen(hour, 'minutes')).toBe('0')
  const other = card({ pickedMin: 95 })
  expect(pressed(other)).toEqual([])
  expect(other).toContain('time available · 1h 35m')
  expect(chosen(other, 'hours')).toBe('1')
  expect(chosen(other, 'minutes')).toBe('35')
  // A length off the five minute list still shows as what it is.
  expect(chosen(card({ pickedMin: 47 }), 'minutes')).toBe('47')
})
