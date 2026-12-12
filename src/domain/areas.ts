// Purpose, connection, mind, creativity and projects are judged by Chase, not counted (2026-11-25).
// Each holds the things he names in it; each thing carries his answer to "happy with how often", asked again once
// a month. A thing can carry a streak he types in. A challenge is a count toward a target, with or without a date.
// Logging is optional: a log is a record, and it moves any open challenge on the same thing.

import { isSliceProject, projectsWork, type ProjectGoal } from './projectPlan'
import type { ProjectStep } from './projectSteps'
import type { Activity, Goal, LifeDomain, Project } from './types'
import { finishedGoalsLift } from '../goals/goalData'

export const CHECK_AREAS = ['purpose', 'connection', 'mind', 'creativity', 'projects'] as const
export type CheckArea = typeof CHECK_AREAS[number]
export const isCheckArea = (area: LifeDomain): area is CheckArea => (CHECK_AREAS as readonly string[]).includes(area)

// Connection is three slices of its own (Chase, 2026-12-09): romantic, friends, family. Everything kept in connection
// belongs to one of them; what was there before the split, and anything that names none, is friends.
export const CONNECTION_PARTS = ['romantic', 'friends', 'family'] as const
export type ConnectionPart = typeof CONNECTION_PARTS[number]
export const isConnectionPart = (value: unknown): value is ConnectionPart => (CONNECTION_PARTS as readonly unknown[]).includes(value)
export const partOf = (item: { part?: ConnectionPart }): ConnectionPart => item.part ?? 'friends'
const inPart = (item: { area: CheckArea; part?: ConnectionPart }, part?: ConnectionPart) => !part || (item.area === 'connection' && partOf(item) === part)

export type Happy = 'happy' | 'more' | 'not'
export const HAPPY: Happy[] = ['happy', 'more', 'not']
export const happyLabels: Record<Happy, string> = { happy: 'happy', more: 'could be more', not: 'not happy' }
const happyScore: Record<Happy, number> = { happy: 1, more: 0.5, not: 0 }

/** An answer older than this is due again: the slice dims and keeps its last fill. */
export const CHECK_STALE_DAYS = 35
/** Logs, and challenges that are over, are kept this long; a year of reviews needs no more. */
export const AREA_KEEP_DAYS = 400

export type AreaThing = {
  id: string
  area: CheckArea
  /** Which of connection's three slices it is in. */
  part?: ConnectionPart
  title: string
  happy?: Happy
  /** The day the answer was given. */
  happyOn?: string
  /** A run kept somewhere else (a language app), typed in whenever. Never ticked daily here. */
  streak?: number
  streakOn?: string
}

/** What moves a challenge: taps and logs, days with a journal entry, or books finished. */
export type ChallengeCounts = 'logs' | 'journal' | 'books'

export type Challenge = {
  id: string
  area: CheckArea
  part?: ConnectionPart
  thingId?: string
  title: string
  target: number
  counts: ChallengeCounts
  startOn: string
  /** Left out for a count with no deadline, such as songs learned. */
  by?: string
  /** Marked by hand, on top of whatever the logs say. */
  taps: number
  metOn?: string
}

export type AreaLog = {
  id: string
  area: CheckArea
  part?: ConnectionPart
  thingId?: string
  on: string
  note?: string
  minutes?: number
  withPeople?: string[]
}

export type Book = { id: string; title: string; startedOn: string; finishedOn?: string; readOn: string[] }

export type AreaFields = { areaThings: AreaThing[]; areaChallenges: Challenge[]; areaLogs: AreaLog[]; books: Book[] }
export const emptyAreaFields: AreaFields = { areaThings: [], areaChallenges: [], areaLogs: [], books: [] }

/** What a reading needs from outside the area's own records. */
export type AreaContext = {
  projects?: Project[]
  /** The projects' steps and goals: how far along they are fills part of the projects slice (issue #88). */
  projectSteps?: ProjectStep[]
  projectGoals?: ProjectGoal[]
  activities?: Activity[]
  journalDays?: string[]
  /** Records kept somewhere else that count as logs (trips, issue #84). Never stored with the area's own. */
  logs?: AreaLog[]
  /** Goals planned from his words (issue #44): one finished lately raises its slice. */
  goals?: Goal[]
}

/** The area's own logs and those the context brings. */
export const logsOf = (state: Pick<AreaFields, 'areaLogs'>, context: AreaContext = {}): AreaLog[] => context.logs?.length ? [...state.areaLogs, ...context.logs] : state.areaLogs

export type ChallengeStanding = {
  challenge: Challenge
  count: number
  state: 'met' | 'on pace' | 'behind' | 'no date' | 'missed'
  /** 0 to 1: this challenge's share of the slice. */
  score: number
  progress: number
  /** Over: met with no date, or its date has gone by. */
  past: boolean
}

export type ThingStanding = { thing: AreaThing; due: boolean }

export type AreaReading = {
  area: CheckArea
  /** Set when this reads one of connection's three slices. */
  part?: ConnectionPart
  /** On connection as a whole: its three slices, which its fill is the average of. */
  parts?: Record<ConnectionPart, AreaReading>
  /** 0 to 1; left out until a thing has an answer or a challenge is open. */
  fill?: number
  things: ThingStanding[]
  challenges: ChallengeStanding[]
  past: ChallengeStanding[]
  /** Projects only: how far along the projects' steps, sub-projects and goals are, 0 to 1, when any have some. */
  work?: number
  /** An answer is missing or older than CHECK_STALE_DAYS. */
  due: boolean
  /** A thing is "not happy" or a challenge is behind. */
  drifting: boolean
  logged28: number
}

const dayMs = 86_400_000
const ms = (day: string) => new Date(`${day}T00:00:00Z`).getTime()
const iso = (time: number) => new Date(time).toISOString().slice(0, 10)
const clamp = (value: number) => Math.min(1, Math.max(0, value))
export const daysAgo = (today: string, days: number) => iso(ms(today) - days * dayMs)

export const projectThingId = (projectId: string) => `project:${projectId}`

/**
 * The things in an area. In projects they are the personal projects still open, and the standing ones whether
 * open or done (issue #89), each with the answer kept for it. A sub-project is part of its parent, not one of them.
 */
export function thingsOf(area: CheckArea, state: AreaFields, projects: Project[] = [], part?: ConnectionPart): AreaThing[] {
  if (area !== 'projects') return state.areaThings.filter((item) => item.area === area && inPart(item, part))
  return projects
    .filter((project) => isSliceProject(project, projects))
    .map((project) => ({ ...state.areaThings.find((item) => item.id === projectThingId(project.id)), id: projectThingId(project.id), area, title: project.title }))
}

export function challengeCount(challenge: Challenge, state: AreaFields, context: AreaContext = {}): number {
  const within = (day: string | undefined): day is string => !!day && day >= challenge.startOn && (!challenge.by || day <= challenge.by)
  if (challenge.counts === 'journal') return (context.journalDays ?? []).filter(within).length
  if (challenge.counts === 'books') return state.books.filter((book) => within(book.finishedOn)).length
  const logs = logsOf(state, context).filter((log) => log.area === challenge.area && (challenge.area !== 'connection' || partOf(log) === partOf(challenge)) && (!challenge.thingId || log.thingId === challenge.thingId) && within(log.on))
  return challenge.taps + logs.length
}

/**
 * Where a challenge stands today. With a date, the count should rise in a straight line from the day it was set;
 * it is behind only once a whole one short of that line. Without a date it is never behind and scores how far along it is.
 * A dated challenge stays in the slice until its date, met or not; an undated one leaves when it is met.
 */
export function challengeStanding(challenge: Challenge, state: AreaFields, today: string, context: AreaContext = {}): ChallengeStanding {
  const count = challengeCount(challenge, state, context)
  const progress = challenge.target > 0 ? clamp(count / challenge.target) : 1
  const met = count >= challenge.target
  const over = !!challenge.by && challenge.by < today
  if (met) return { challenge, count, state: 'met', score: 1, progress: 1, past: over || !challenge.by }
  if (over) return { challenge, count, state: 'missed', score: 0, progress, past: true }
  if (!challenge.by) return { challenge, count, state: 'no date', score: progress, progress, past: false }
  const span = ms(challenge.by) - ms(challenge.startOn) + dayMs
  const expected = challenge.target * clamp((ms(today) - ms(challenge.startOn) + dayMs) / span)
  const onPace = count >= Math.floor(expected)
  return { challenge, count, state: onPace ? 'on pace' : 'behind', score: onPace ? 1 : clamp(count / expected), progress, past: false }
}

/** "1 of 2 · behind", the line a challenge row and a review share. */
export function challengeText(standing: ChallengeStanding): string {
  const head = `${standing.count} of ${standing.challenge.target}`
  return standing.state === 'no date' ? head : `${head} · ${standing.state}`
}

/**
 * How an area reads today. The fill is the average of the answers (happy 1, could be more a half, not happy nothing);
 * with challenges open, the answers are half and the challenges the other half, the split the body slice uses.
 * Projects adds a third part as soon as a project has steps, sub-projects or goals: how far along they are.
 * Connection is read a slice at a time: with `part` this is that slice, and without it the fill is the average of
 * the three, each weighing the same however many things it holds.
 */
export function areaReading(area: CheckArea, state: AreaFields, today: string, context: AreaContext = {}, part?: ConnectionPart): AreaReading {
  const stale = daysAgo(today, CHECK_STALE_DAYS)
  const things = thingsOf(area, state, context.projects, part).map((thing) => ({ thing, due: !thing.happy || !thing.happyOn || thing.happyOn <= stale }))
  const standings = state.areaChallenges.filter((item) => item.area === area && inPart(item, part)).map((item) => challengeStanding(item, state, today, context))
  const challenges = standings.filter((item) => !item.past)
  const answers = things.flatMap((item) => item.thing.happy ? [happyScore[item.thing.happy]] : [])
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  // Projects also fills from how far along its projects' steps, sub-projects and goals are (issue #88).
  const work = area === 'projects' && context.projects ? projectsWork({ projects: context.projects, projectSteps: context.projectSteps ?? [], projectGoals: context.projectGoals }) : undefined
  // A goal planned under this slice and finished lately raises it (issue #44).
  const lift = !part && context.goals ? finishedGoalsLift(context.goals, area, today) : undefined
  const parts = [answers.length ? average(answers) : undefined, challenges.length ? average(challenges.map((item) => item.score)) : undefined, work, lift].filter((value): value is number => value !== undefined)
  const from = daysAgo(today, 28)
  const slices = area === 'connection' && !part ? Object.fromEntries(CONNECTION_PARTS.map((item) => [item, areaReading(area, state, today, context, item)])) as Record<ConnectionPart, AreaReading> : undefined
  const fills = slices ? Object.values(slices).flatMap((item) => item.fill ?? []) : parts
  return {
    area,
    ...(part ? { part } : {}),
    ...(slices ? { parts: slices } : {}),
    ...(fills.length ? { fill: average(fills) } : {}),
    things,
    challenges,
    past: standings.filter((item) => item.past).sort((a, b) => (b.challenge.by ?? b.challenge.metOn ?? '').localeCompare(a.challenge.by ?? a.challenge.metOn ?? '')),
    ...(work !== undefined ? { work } : {}),
    due: things.some((item) => item.due),
    drifting: things.some((item) => item.thing.happy === 'not') || challenges.some((item) => item.state === 'behind'),
    logged28: logsOf(state, context).filter((log) => log.area === area && inPart(log, part) && log.on > from && log.on <= today).length,
  }
}

export function areaReadings(state: AreaFields, today: string, context: AreaContext = {}): Record<CheckArea, AreaReading> {
  return Object.fromEntries(CHECK_AREAS.map((area) => [area, areaReading(area, state, today, context)])) as Record<CheckArea, AreaReading>
}

/** Every thing whose answer is due, across the areas that are on: what the month review asks about. */
export function dueThings(state: AreaFields, today: string, off: LifeDomain[] = [], context: AreaContext = {}): AreaThing[] {
  return CHECK_AREAS.filter((area) => !off.includes(area)).flatMap((area) => areaReading(area, state, today, context).things.filter((item) => item.due).map((item) => item.thing))
}

/**
 * Marks challenges met on the day they got there, and lets old records leave: logs after AREA_KEEP_DAYS, challenges
 * that long after their date or the day they were met, finished books and read days the same.
 */
export function settleAreas<T extends AreaFields>(state: T, today: string, context: AreaContext = {}): T {
  const oldest = daysAgo(today, AREA_KEEP_DAYS)
  const areaLogs = state.areaLogs.filter((log) => log.on > oldest)
  const books = state.books.filter((book) => !book.finishedOn || book.finishedOn > oldest).map((book) => book.readOn.some((day) => day <= oldest) ? { ...book, readOn: book.readOn.filter((day) => day > oldest) } : book)
  const kept = { ...state, areaLogs, books }
  const areaChallenges = state.areaChallenges
    .map((challenge) => !challenge.metOn && challengeCount(challenge, kept, context) >= challenge.target ? { ...challenge, metOn: today } : challenge)
    .filter((challenge) => (challenge.by ?? challenge.metOn ?? today) > oldest)
  const same = areaLogs.length === state.areaLogs.length && JSON.stringify(books) === JSON.stringify(state.books) && JSON.stringify(areaChallenges) === JSON.stringify(state.areaChallenges)
  return same ? state : { ...state, areaLogs, books, areaChallenges }
}

/** Saves an answer. A project's thing is made the first time it is answered. */
export function withHappy<T extends AreaFields>(state: T, thing: Pick<AreaThing, 'id' | 'area' | 'title'>, happy: Happy, today: string): T {
  const stored = state.areaThings.find((item) => item.id === thing.id)
  const next: AreaThing = { ...stored, id: thing.id, area: thing.area, title: thing.title, happy, happyOn: today }
  return { ...state, areaThings: stored ? state.areaThings.map((item) => item.id === thing.id ? next : item) : [...state.areaThings, next] }
}

export function withThing<T extends AreaFields>(state: T, thing: AreaThing): T {
  const exists = state.areaThings.some((item) => item.id === thing.id)
  return { ...state, areaThings: exists ? state.areaThings.map((item) => item.id === thing.id ? thing : item) : [...state.areaThings, thing] }
}

/** A dropped thing takes its answer with it. Its challenges and logs stay, no longer tied to it. */
export function withoutThing<T extends AreaFields>(state: T, id: string): T {
  const untie = <Item extends { thingId?: string }>(item: Item): Item => {
    if (item.thingId !== id) return item
    const { thingId: _dropped, ...rest } = item
    return rest as Item
  }
  return { ...state, areaThings: state.areaThings.filter((item) => item.id !== id), areaChallenges: state.areaChallenges.map(untie), areaLogs: state.areaLogs.map(untie) }
}

export function withChallenge<T extends AreaFields>(state: T, challenge: Challenge, today: string, context: AreaContext = {}): T {
  const exists = state.areaChallenges.some((item) => item.id === challenge.id)
  return settleAreas({ ...state, areaChallenges: exists ? state.areaChallenges.map((item) => item.id === challenge.id ? challenge : item) : [...state.areaChallenges, challenge] }, today, context)
}

export function withoutChallenge<T extends AreaFields>(state: T, id: string): T {
  return { ...state, areaChallenges: state.areaChallenges.filter((item) => item.id !== id) }
}

/**
 * Where a thing or a challenge counts: one of the areas judged by answers, with connection named by its three slices.
 * In the wheel's order. Projects holds challenges only: its things are the projects themselves.
 */
export const PLACES = ['purpose', ...CONNECTION_PARTS, 'mind', 'creativity', 'projects'] as const
export type Place = typeof PLACES[number]
export const THING_PLACES: Place[] = PLACES.filter((place) => place !== 'projects')
export const isPlace = (value: unknown): value is Place => (PLACES as readonly unknown[]).includes(value)
export const placeOf = (item: { area: CheckArea; part?: ConnectionPart }): Place => item.area === 'connection' ? partOf(item) : item.area as Place
export const placeArea = (place: Place): { area: CheckArea; part?: ConnectionPart } => isConnectionPart(place) ? { area: 'connection', part: place } : { area: place as CheckArea }

function placed<Item extends { area: CheckArea; part?: ConnectionPart }>(item: Item, place: Place): Item {
  const { part: _part, ...rest } = item
  return { ...rest, ...placeArea(place) } as unknown as Item
}

/**
 * Moves a thing to another slice. Its challenges and its logs go with it, so what it counted stays counted.
 * A project's thing cannot move: it is the project. Nothing changes when the thing or the place is not one.
 */
export function withThingIn<T extends AreaFields>(state: T, id: string, place: Place, today: string, context: AreaContext = {}): T {
  const thing = state.areaThings.find((item) => item.id === id)
  if (!thing || thing.area === 'projects' || !(THING_PLACES as readonly string[]).includes(place) || placeOf(thing) === place) return state
  const follow = <Item extends { area: CheckArea; part?: ConnectionPart; thingId?: string }>(item: Item) => item.thingId === id ? placed(item, place) : item
  return settleAreas({
    ...state,
    areaThings: state.areaThings.map((item) => item.id === id ? placed(item, place) : item),
    areaChallenges: state.areaChallenges.map((item) => {
      const moved = follow(item)
      return moved !== item && moved.counts !== 'logs' && moved.area !== 'mind' ? { ...moved, counts: 'logs' as const } : moved
    }),
    areaLogs: state.areaLogs.map(follow),
  }, today, context)
}

/**
 * Moves a challenge to another slice. It keeps its count by hand; it lets go of a thing that is not in the new slice,
 * and away from mind it counts what is marked, since journal days and books are mind's.
 */
export function withChallengeIn<T extends AreaFields>(state: T, id: string, place: Place, today: string, context: AreaContext = {}): T {
  const challenge = state.areaChallenges.find((item) => item.id === id)
  if (!challenge || placeOf(challenge) === place) return state
  const moved = placed(challenge, place)
  const { thingId, ...loose } = moved
  const keepsThing = !!thingId && state.areaThings.some((item) => item.id === thingId && placeOf(item) === place)
  const next: Challenge = { ...(keepsThing ? moved : loose), ...(moved.area !== 'mind' && moved.counts !== 'logs' ? { counts: 'logs' as const } : {}) }
  return withChallenge(state, next, today, context)
}

/** One more, or one fewer, marked by hand. */
export function withTap<T extends AreaFields>(state: T, id: string, delta: number, today: string, context: AreaContext = {}): T {
  return settleAreas({ ...state, areaChallenges: state.areaChallenges.map((item) => item.id === id ? { ...item, taps: Math.max(0, item.taps + delta) } : item) }, today, context)
}

export function withLog<T extends AreaFields>(state: T, log: AreaLog, today: string, context: AreaContext = {}): T {
  return settleAreas({ ...state, areaLogs: [...state.areaLogs, log] }, today, context)
}

export function withoutLog<T extends AreaFields>(state: T, id: string): T {
  return { ...state, areaLogs: state.areaLogs.filter((item) => item.id !== id) }
}

export function withBook<T extends AreaFields>(state: T, book: Book): T {
  return { ...state, books: [...state.books, book] }
}

/** Ticks or unticks a day's reading. */
export function withReadDay<T extends AreaFields>(state: T, bookId: string, day: string): T {
  return { ...state, books: state.books.map((book) => book.id !== bookId ? book : { ...book, readOn: book.readOn.includes(day) ? book.readOn.filter((item) => item !== day) : [...book.readOn, day].sort() }) }
}

export function withBookFinished<T extends AreaFields>(state: T, bookId: string, today: string, context: AreaContext = {}): T {
  return settleAreas({ ...state, books: state.books.map((book) => book.id === bookId ? { ...book, finishedOn: today } : book) }, today, context)
}

export function withoutBook<T extends AreaFields>(state: T, bookId: string): T {
  return { ...state, books: state.books.filter((book) => book.id !== bookId) }
}

/** What a project got in the last 28 days: tasks finished, and the time on them plus any sessions logged by hand. */
export function projectWork(project: Project, state: AreaFields, activities: Activity[], today: string): { tasks: number; minutes: number } {
  const from = daysAgo(today, 28)
  const recent = (day: string) => day > from && day <= today
  const done = activities.filter((item) => item.kind === 'task-completed' && item.projectId === project.id && recent(item.occurredAt.slice(0, 10)))
  const sessions = state.areaLogs.filter((log) => log.area === 'projects' && log.thingId === projectThingId(project.id) && recent(log.on))
  return {
    tasks: done.length,
    minutes: done.reduce((sum, item) => sum + (item.estimateDeltaMin ?? item.minutes ?? 0), 0) + sessions.reduce((sum, log) => sum + (log.minutes ?? 0), 0),
  }
}

/** What mind shows beside its things: journal days, days read and books finished, counted and never read. */
export function mindFacts(state: AreaFields, today: string, journalDays: string[] = []): { journalDays: number; readDays: number; booksFinished: number } {
  const from = daysAgo(today, 28)
  const recent = (day: string) => day > from && day <= today
  return {
    journalDays: journalDays.filter(recent).length,
    readDays: new Set(state.books.flatMap((book) => book.readOn).filter(recent)).size,
    booksFinished: state.books.filter((book) => book.finishedOn?.slice(0, 4) === today.slice(0, 4)).length,
  }
}
