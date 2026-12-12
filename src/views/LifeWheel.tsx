import { useId, useLayoutEffect, useRef } from 'react'
import { sliceName, type RingArc } from '../domain/lifeRing'
import type { RatedSlice } from '../domain/sliceRating'
import type { LifeDomain } from '../domain/types'

export const wheelHue: Record<LifeDomain, string> = {
  body: '#e0564d',
  purpose: '#e39b2e',
  connection: '#d8508f',
  projects: '#4f9d5b',
  mind: '#3f7fd6',
  creativity: '#9b5de5',
  money: '#2aa08a',
  rest: '#6b7fd7',
}

const INNER = 26
const OUTER = 100
// The radius the names run along, their middle held clear of the rim.
const LABEL = 111
const VIEW = { x: 170, y: 122 }
// The space between two slices, in the wheel's own units. It is the same width from the rim to the hub: each side of a slice runs parallel to the seam, half the gap away from it.
const GAP = 3
// The space between the bands that share one area's slice, from the rim in.
const PART_GAP = 1.5
// The first slice starts at 9 o'clock and the rest follow clockwise, so the slices split evenly left and right with a seam at the top and bottom.
const START = 270

function point(radius: number, degrees: number): string {
  const radians = ((degrees - 90) * Math.PI) / 180
  return `${(radius * Math.cos(radians)).toFixed(2)} ${(radius * Math.sin(radians)).toFixed(2)}`
}

/** A slice between two seams, held half a gap back from each along its whole side. The gap at its end is the one at its start unless given. */
function wedge(from: number, to: number, inner: number, outer: number, gap = GAP, gapTo = gap): string {
  const large = to - from > 180 ? 1 : 0
  // The angle that puts a point at this radius half a gap away from the seam.
  const back = (radius: number, width: number) => (Math.asin(Math.min(1, width / 2 / radius)) * 180) / Math.PI
  return `M${point(inner, from + back(inner, gap))} L${point(outer, from + back(outer, gap))} A${outer} ${outer} 0 ${large} 1 ${point(outer, to - back(outer, gapTo))} L${point(inner, to - back(inner, gapTo))} A${inner} ${inner} 0 ${large} 0 ${point(inner, from + back(inner, gap))} Z`
}

/**
 * The arc a slice's name is written along, just outside the rim. Text runs from a path's start to its end with its
 * top on the left of the way it runs, so on the top half the arc goes clockwise and the name sits on it, and on the
 * bottom half it goes back the other way and the name hangs from it: either way it reads left to right, never upside down.
 */
export function labelArc(from: number, to: number, radius = LABEL): string {
  const mid = (from + to) / 2
  const large = to - from > 180 ? 1 : 0
  const below = Math.cos((mid * Math.PI) / 180) < 0
  return below
    ? `M${point(radius, to)} A${radius} ${radius} 0 ${large} 0 ${point(radius, from)}`
    : `M${point(radius, from)} A${radius} ${radius} 0 ${large} 1 ${point(radius, to)}`
}

/** Whether an area split in parts shows them: only while it or one of them is open. */
export function revealed(whole: RingArc, selected?: RatedSlice): boolean {
  return selected !== undefined && (selected === whole.domain || (whole.parts ?? []).some((part) => sliceName(part) === selected))
}

/** How vivid a slice should read: 0 is grey, 1 is the domain's full hue. */
export function sliceHealth(arc: RingArc): number {
  if (arc.state === 'dormant' || arc.state === 'unknown' || arc.fill === undefined) return 0
  return arc.focus ? Math.min(arc.fill, 0.45) : arc.fill
}

export function LifeWheel({ arcs, selected, compact, onSelect }: { arcs: RingArc[]; selected?: RatedSlice; compact?: boolean; onSelect: (slice: RatedSlice) => void }) {
  const frame = useRef<HTMLDivElement>(null)
  const last = useRef<DOMRect | undefined>(undefined)

  // FLIP: move smoothly between the full and compact positions.
  useLayoutEffect(() => {
    const element = frame.current
    if (!element || typeof element.animate !== 'function') return
    const next = element.getBoundingClientRect()
    const prev = last.current
    last.current = next
    if (!prev || prev.width === next.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const scale = prev.width / next.width
    element.animate(
      [{ transformOrigin: 'top left', transform: `translate(${prev.left - next.left}px, ${prev.top - next.top}px) scale(${scale})` }, { transformOrigin: 'top left', transform: 'none' }],
      { duration: 380, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    )
  }, [compact])

  // The names' arcs are found by id, so each wheel on the page keeps its own.
  const ids = `wheel${useId().replace(/[^\w-]/g, '')}`
  const step = 360 / arcs.length
  return <div className={`wheel-frame${compact ? ' is-compact' : ''}`} ref={frame}>
    <svg className="wheel" viewBox={`-${VIEW.x} -${VIEW.y} ${VIEW.x * 2} ${VIEW.y * 2}`} role="group" aria-label="life wheel">
      {arcs.flatMap((whole, index) => {
        // An area split in parts is one slice, reading their average, until it or one of its parts is opened. Then the
        // slice keeps its whole width and its parts are bands across it, the first at the rim and the last at the hub.
        const parts = whole.parts && revealed(whole, selected) ? whole.parts : [whole]
        const depth = (OUTER - INNER - PART_GAP * (parts.length - 1)) / parts.length
        return parts.map((arc, at) => {
          const outer = OUTER - at * (depth + PART_GAP)
          return { arc, from: START + index * step, to: START + (index + 1) * step, inner: outer - depth, outer, first: at === 0, last: at === parts.length - 1 }
        })
      }).map(({ arc, from, to, inner, outer, first, last }) => {
        const name = sliceName(arc)
        const health = sliceHealth(arc)
        const extent = arc.fill === undefined ? 0 : inner + (outer - inner) * Math.max(0.12, arc.fill)
        const hue = wheelHue[arc.domain]
        // With the whole opened, its parts stay lit to be picked.
        const dim = selected !== undefined && selected !== name && !(arc.part && selected === arc.domain)
        // The slice keeps its area's name; its bands are named on the cards under the wheel.
        const label = arc.part ? arc.domain : name
        const pathId = `${ids}-label-${name}`
        return <g key={name} className={`slice${dim ? ' is-dim' : ''}${selected === name ? ' is-selected' : ''}${arc.state === 'dormant' ? ' is-dormant' : ''}${arc.stale ? ' is-stale' : ''}`} style={{ '--hue': hue } as React.CSSProperties}>
          <path className="slice-track" d={wedge(from, to, inner, outer)} />
          {extent > 0 && <path className="slice-fill" d={wedge(from, to, inner, extent)} style={{ fill: `color-mix(in oklch, ${hue} ${Math.round(25 + 75 * health)}%, var(--muted))` }} />}
          <path className="slice-hit" d={wedge(from, to, inner - (last ? 4 : PART_GAP / 2), outer + (first ? 4 : PART_GAP / 2), 0)} role="button" tabIndex={0} aria-label={`${name}${arc.fill === undefined ? ` · ${arc.state}` : ` · ${Math.round(arc.fill * 100)}%`}${arc.stale ? ' · check-in due' : ''}`} aria-pressed={selected === name}
            onClick={() => onSelect(name)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(name) } }} />
          {first && <defs><path id={pathId} className="slice-label-path" d={labelArc(from, to)} /></defs>}
          {first && <text className="slice-label" textAnchor="middle" dominantBaseline="central"><textPath href={`#${pathId}`} startOffset="50%">{label}</textPath></text>}
        </g>
      })}
    </svg>
  </div>
}
