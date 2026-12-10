import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { areaReadings, emptyAreaFields } from '../domain/areas'
import { buildLifeRing } from '../domain/lifeRing'
import { LifeWheel, sliceHealth } from './LifeWheel'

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

it('runs the areas clockwise from 9 o\'clock, four to a side', () => {
  const html = renderToStaticMarkup(<LifeWheel arcs={ring} onSelect={() => {}} />)
  const at = (area: string) => {
    const [, x, y] = html.match(new RegExp(`x="(-?[\\d.]+)" y="(-?[\\d.]+)"[^>]*>${area}<`))!
    return { x: Number(x), y: Number(y) }
  }
  const clock = (area: string) => (Math.atan2(at(area).x, -at(area).y) * 6 / Math.PI + 12) % 12
  expect(ring.map((arc) => Math.round(clock(arc.domain) * 4) / 4)).toEqual([9.75, 11.25, 0.75, 2.25, 3.75, 5.25, 6.75, 8.25])
  expect(ring.map((arc) => arc.domain)).toEqual(['purpose', 'connection', 'body', 'mind', 'creativity', 'projects', 'money', 'rest'])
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
  const clock = (name: string) => {
    const [, x, y] = html.match(new RegExp(`x="(-?[\\d.]+)" y="(-?[\\d.]+)"[^>]*>${name}<`))!
    return (Math.atan2(Number(x), -Number(y)) * 6 / Math.PI + 12) % 12
  }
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
