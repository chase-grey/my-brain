import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { areaReadings, emptyAreaFields } from '../domain/areas'
import { buildLifeRing } from '../domain/lifeRing'
import { labelArc, LifeWheel, sliceHealth } from './LifeWheel'

const today = '2026-11-04'
const ring = buildLifeRing(
  [{ domain: 'body', on: '2026-11-01', value: 6 }, { domain: 'mind', on: '2026-10-20', value: 1 }],
  [{ domain: 'body', commitment28: 8 }, { domain: 'mind', commitment28: 4 }, { domain: 'rest', commitment28: 4 }],
  today,
)

it('draws one slice per life domain with its fill in the label', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} onSelect={() => {}} />)
  expect(html.match(/role="button"/g)).toHaveLength(8)
  expect(html).toContain('aria-label="body · 75%"')
  expect(html).toContain('aria-label="rest · unknown"')
  expect(html).toContain('aria-label="purpose · dormant"')
  expect(html).toContain('is-dormant')
})

// A name's arc, as drawn: where it starts and ends, which way it turns, and the point halfway along it.
function labelPath(html: string, name: string) {
  const [, id] = html.match(new RegExp(`<textPath href="#([^"]+)"[^>]*>${name}<`))!
  const [, x1, y1, sweep, x2, y2] = html.match(new RegExp(`id="${id}"[^>]* d="M(-?[\\d.]+) (-?[\\d.]+) A[\\d.]+ [\\d.]+ 0 [01] ([01]) (-?[\\d.]+) (-?[\\d.]+)"`))!
  const start = { x: Number(x1), y: Number(y1) }
  const end = { x: Number(x2), y: Number(y2) }
  return { start, end, sweep, mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } }
}

function labelClock(html: string, name: string): number {
  const { mid } = labelPath(html, name)
  return (Math.atan2(mid.x, -mid.y) * 6 / Math.PI + 12) % 12
}

it('runs the areas clockwise from 9 o\'clock, four to a side', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} onSelect={() => {}} />)
  const clock = (area: string) => labelClock(html, area)
  expect(ring.map((arc) => Math.round(clock(arc.domain) * 4) / 4)).toEqual([9.75, 11.25, 0.75, 2.25, 3.75, 5.25, 6.75, 8.25])
  expect(ring.map((arc) => arc.domain)).toEqual(['purpose', 'connection', 'body', 'mind', 'creativity', 'projects', 'money', 'rest'])
})

it('curves each name along its slice, reading left to right and never upside down', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} onSelect={() => {}} />)
  for (const { domain } of ring) {
    const { start, end, sweep, mid } = labelPath(html, domain)
    // It follows the circle outside the rim.
    expect(Math.hypot(start.x, start.y)).toBeGreaterThan(100)
    // Left to right.
    expect(end.x).toBeGreaterThan(start.x)
    // A name's top is outward on a clockwise arc and inward on one turning back: either way it points up the screen.
    expect(sweep === '1' ? mid.y : -mid.y).toBeLessThan(0)
  }
  // The bottom half is flipped.
  expect(labelPath(html, 'projects').sweep).toBe('0')
  expect(labelPath(html, 'body').sweep).toBe('1')
})

it('never draws a name upside down, wherever its slice falls', () => {
  for (let from = 0; from < 360; from += 15) {
    const [, x1, y1, sweep, x2, y2] = labelArc(from, from + 40).match(/M(-?[\d.]+) (-?[\d.]+) A[\d.]+ [\d.]+ 0 [01] ([01]) (-?[\d.]+) (-?[\d.]+)/)!.map(Number)
    const midY = (y1 + y2) / 2
    expect(Number(x2)).toBeGreaterThanOrEqual(Number(x1))
    expect(sweep === 1 ? midY : -midY).toBeLessThanOrEqual(0)
  }
})

it('keeps the gap between slices the same width from the rim to the hub', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} onSelect={() => {}} />)
  // The first slice's first side runs along the seam at 9 o'clock, so its distance from the seam is its y.
  const [, innerY, outerY] = html.match(/class="slice-track" d="M-?[\d.]+ (-?[\d.]+) L-?[\d.]+ (-?[\d.]+) /)!
  expect(Number(innerY)).not.toBe(0)
  expect(Number(innerY)).toBeCloseTo(Number(outerY), 1)
})

it('reads healthier slices as more of their own hue', () => {
  const body = ring.find((arc) => arc.domain === 'body')!
  const mind = ring.find((arc) => arc.domain === 'mind')!
  const purpose = ring.find((arc) => arc.domain === 'purpose')!
  expect(sliceHealth(body)).toBeGreaterThan(sliceHealth(mind))
  expect(sliceHealth(purpose)).toBe(0)
})

it('dims every other slice while one is selected', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} selected="body" compact onSelect={() => {}} />)
  expect(html.match(/is-dim/g)).toHaveLength(7)
  expect(html).toContain('is-selected')
  expect(html).toContain('is-compact')
})

it('draws connection as one slice until it is opened', () => {
  const split = buildLifeRing([], [], today, [], undefined, { areas: areaReadings(emptyAreaFields, today) })
  const html = renderToStaticMarkup(<LifeWheel arcs={split} onSelect={() => {}} />)
  expect(html.match(/role="button"/g)).toHaveLength(8)
  expect(html).toContain('>connection<')
  expect(html).not.toContain('>friends<')
  const other = renderToStaticMarkup(<LifeWheel arcs={split} selected="body" compact onSelect={() => {}} />)
  expect(other).not.toContain('>friends<')
})

it('shows connection\'s three, lit, once connection is tapped', () => {
  const split = buildLifeRing([], [], today, [], undefined, { areas: areaReadings(emptyAreaFields, today) })
  const html = renderToStaticMarkup(<LifeWheel arcs={split} selected="connection" onSelect={() => {}} />)
  expect(html.match(/role="button"/g)).toHaveLength(10)
  // The slice keeps connection's name; the three are named on the cards under the wheel.
  expect(html.match(/>connection</g)).toHaveLength(1)
  expect(html).not.toContain('>friends<')
  // The seven other areas dim; the three are there to be picked.
  expect(html.match(/is-dim/g)).toHaveLength(7)
})

it('draws connection\'s three as bands across its slice, romantic at the rim and family at the hub', () => {
  const split = buildLifeRing([], [], today, [], undefined, { areas: areaReadings(emptyAreaFields, today) })
  const html = renderToStaticMarkup(<LifeWheel arcs={split} selected="friends" onSelect={() => {}} />)
  expect(html.match(/role="button"/g)).toHaveLength(10)
  const clock = (name: string) => labelClock(html, name)
  // Connection keeps its whole width, from half past ten to twelve, and nothing else has moved.
  expect(Math.round(clock('connection') * 4) / 4).toBe(11.25)
  // Each band starts at the same seam and sits further in than the one before it. A band's path opens on its inner edge.
  const start = (name: string) => {
    const [, x, y] = html.match(new RegExp(`class="slice-hit" d="M(-?[\\d.]+) (-?[\\d.]+)[^"]*" role="button" tabindex="0" aria-label="${name} `))!
    return { radius: Math.hypot(Number(x), Number(y)), clock: (Math.atan2(Number(x), -Number(y)) * 6 / Math.PI + 12) % 12 }
  }
  const [romantic, friends, family] = ['romantic', 'friends', 'family'].map(start)
  expect(romantic.radius).toBeGreaterThan(friends.radius)
  expect(friends.radius).toBeGreaterThan(family.radius)
  expect([romantic, friends, family].map((band) => Math.round(band.clock * 4) / 4)).toEqual([10.5, 10.5, 10.5])
  expect(Math.round(clock('purpose') * 4) / 4).toBe(9.75)
  expect(Math.round(clock('body') * 4) / 4).toBe(0.75)
  expect(html.match(/is-dim/g)).toHaveLength(9)
  expect(html).toContain('aria-label="friends · dormant" aria-pressed="true"')
})
