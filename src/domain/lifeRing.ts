import { CONNECTION_PARTS, isCheckArea, type AreaReading, type CheckArea, type ConnectionPart } from './areas'
import type { BodyReading } from './bodyTracker'
import type { MoneyReading } from './money'
import type { RestReading } from './rest'
import { ratingOf, type RatingReading, type SliceRating } from './sliceRating'
import type { LifeDomain } from './types'

export type RingEvidence = {
  domain: LifeDomain
  on: string
  value: number
}

export type RingCommitment = {
  domain: LifeDomain
  commitment28: number
}

export type RingArc = {
  domain: LifeDomain
  /** Set on one of connection's three slices; `domain` is then connection. */
  part?: ConnectionPart
  /** On connection: its three slices. The wheel draws these in its place, and its own fill is their average. */
  parts?: RingArc[]
  fill?: number
  drift?: number
  state: 'unknown' | 'dormant' | 'establishing' | 'early-signal' | 'ready'
  focus: boolean
  /** Set on the body slice when workout-tracker is the source: the slice reads this, not a 28-day target. */
  tracker?: BodyReading
  /** Set on the money slice when money goals are set: the slice reads how they stand. */
  money?: MoneyReading
  /** Set on the rest slice when the phone's sleep or screen time has a goal to be read against. */
  rest?: RestReading
  /** Set on purpose, connection, mind, creativity and projects: the slice reads the answers and challenges there. */
  area?: AreaReading
  /** An answer is due again: the slice keeps its last fill and dims. */
  stale?: boolean
  /** His own percent for the slice. While it stands, `fill` is this and `measured` is what the slice would read without it. */
  rated?: RatingReading
  measured?: number
}

// Chase's order, 2026-11-24. Lists read it top to bottom; the wheel runs it clockwise starting at 9 o'clock.
/** Every slice that opens: the ring with connection's three in its place. */
export const openSlices = (ring: RingArc[]): RingArc[] => ring.flatMap((arc) => arc.parts ?? [arc])
/** What a slice is called and rated under. */
export const sliceName = (arc: RingArc) => arc.part ?? arc.domain

export const RING_DOMAINS: LifeDomain[] = ['purpose', 'connection', 'body', 'mind', 'creativity', 'projects', 'money', 'rest']

function median(values: number[]): number | undefined {
  if (!values.length) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * Areas in `off` are left out of the ring altogether. With `body`, the body slice is workout-tracker's reading and needs no target;
 * money with goals and rest with phone readings work the same way. With `areas`, the five areas judged by answers
 * read those and never a 28-day target. A slice in `ratings` shows the percent he gave it, whatever was measured.
 */
export function buildLifeRing(evidence: RingEvidence[], commitments: RingCommitment[], today: string, off: LifeDomain[] = [], body?: BodyReading, more: { money?: MoneyReading; rest?: RestReading; areas?: Record<CheckArea, AreaReading>; ratings?: SliceRating[] } = {}): RingArc[] {
  const todayMs = new Date(`${today}T00:00:00Z`).getTime()
  const ratings = more.ratings ?? []
  return RING_DOMAINS.filter((domain) => !off.includes(domain)).map((domain) => {
    const split = domain === 'connection' ? more.areas?.connection.parts : undefined
    if (!split) return withRating(measure(domain), ratingOf(ratings, domain, today))
    // A rating given to connection before it was split stands for each slice until that slice has one of its own.
    const parts = CONNECTION_PARTS.map((part) => withRating({ ...fromArea(domain, split[part]), part }, ratingOf(ratings, part, today) ?? ratingOf(ratings, domain, today)))
    const fills = parts.flatMap((part) => part.fill ?? [])
    const whole: RingArc = { domain, state: fills.length ? 'ready' : parts.some((part) => part.state === 'unknown') ? 'unknown' : 'dormant', focus: parts.some((part) => part.focus), area: more.areas!.connection, parts }
    if (fills.length) whole.fill = fills.reduce((sum, fill) => sum + fill, 0) / fills.length
    if (parts.some((part) => part.stale)) whole.stale = true
    return whole
  })

  function withRating(arc: RingArc, rated: ReturnType<typeof ratingOf>): RingArc {
    if (!rated) return arc
    const { stale: _stale, drift: _drift, ...rest } = arc
    return { ...rest, fill: rated.percent / 100, state: 'ready', focus: false, rated, ...(arc.fill !== undefined ? { measured: arc.fill } : {}), ...(rated.due ? { stale: true } : {}) }
  }

  function fromArea(domain: LifeDomain, area: AreaReading): RingArc {
    if (area.fill === undefined) return { domain, state: area.things.length ? 'unknown' : 'dormant', focus: false, area }
    return { domain, fill: area.fill, state: 'ready', focus: area.drifting, area, ...(area.due ? { stale: true } : {}) }
  }

  function measure(domain: LifeDomain): RingArc {
    if (domain === 'body' && body) {
      const state = body.weeksTracked < 12 ? 'establishing' : body.weeksTracked < 26 ? 'early-signal' : 'ready'
      return { domain, fill: body.fill, state, focus: false, tracker: body }
    }
    if (domain === 'money' && more.money) {
      const months = more.money.monthsTracked
      return { domain, fill: more.money.fill, state: months < 3 ? 'establishing' : months < 6 ? 'early-signal' : 'ready', focus: false, money: more.money }
    }
    if (domain === 'rest' && more.rest) {
      const days = more.rest.daysTracked
      return { domain, fill: more.rest.fill, state: days < 84 ? 'establishing' : days < 182 ? 'early-signal' : 'ready', focus: false, rest: more.rest }
    }
    if (isCheckArea(domain) && more.areas) return fromArea(domain, more.areas[domain])
    const commitment = commitments.find((item) => item.domain === domain)?.commitment28 ?? 0
    if (commitment === 0) return { domain, state: 'dormant', focus: false }
    const domainEvidence = evidence.filter((item) => item.domain === domain && item.on <= today)
    if (!domainEvidence.length) return { domain, state: 'unknown', focus: false }
    const recent = domainEvidence.filter((item) => todayMs - new Date(`${item.on}T00:00:00Z`).getTime() < 28 * 86_400_000)
    const fill = Math.min(1, recent.reduce((sum, item) => sum + item.value, 0) / commitment)
    const activeWeeks = new Set(domainEvidence.map((item) => {
      const elapsed = Math.floor((todayMs - new Date(`${item.on}T00:00:00Z`).getTime()) / (7 * 86_400_000))
      return elapsed
    })).size
    const state = activeWeeks < (domain === 'creativity' ? 8 : 12) ? 'establishing' : activeWeeks < 26 ? 'early-signal' : 'ready'
    const historical = median(domainEvidence.filter((item) => !recent.includes(item)).map((item) => item.value))
    const drift = historical && historical > 0 ? (fill * commitment - historical) / historical : undefined
    return { domain, fill, drift, state, focus: state !== 'establishing' && drift !== undefined && drift < -0.25 }
  }
}
