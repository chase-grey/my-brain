import type { TaskMailNote } from './mailNote'
import type { DashboardConfig } from '../goals/catalog'

export type Domain = 'personal' | 'work'
export type Priority = 1 | 2 | 3 | 4
export type Place = 'office' | 'home' | 'out'
export type StoreType = 'grocery' | 'online' | 'hardware' | 'thrift' | 'marketplace' | 'other'
export type Recurrence = 'daily' | 'weekdays-135' | 'every' | 'days'
export type TimeWindow = 'morning' | 'day' | 'evening' | 'anytime'
export type Horizon = 'year' | 'season' | 'month'
export type GoalShape = 'pace' | 'block'
export type Kind = 'execution' | 'strategic' | 'habit' | 'delegated'
export type Rhythm = 'pace' | 'burst'
export type Drive = 'enforced' | 'intrinsic'
export type Season = 'winter' | 'spring' | 'summer' | 'fall'
export type Mode = string
export type LifeDomain = 'body' | 'purpose' | 'connection' | 'projects' | 'mind' | 'creativity' | 'money' | 'rest'

export type ProviderTask = {
  id: string
  providerListId?: string
  domain: Domain
  title: string
  dueDate?: string
  completed: boolean
  /** When the provider first had it. Old unsorted tasks are not offered for sorting. */
  createdAt?: string
}

/** The calendar rule, its task and the event a task was made for (issue #84), and the day the event was on. */
export type FromEvent = { rule: string; task: string; event: string; on: string }

export type TaskMeta = {
  notes?: string
  /** Made by a calendar rule for one event: moved with it, and taken away when the event or the rule is. */
  fromEvent?: FromEvent
  /** The email the task was made from: its words to read on the task, and the message to open the thread in my mail. */
  mail?: TaskMailNote
  taskId: string
  domain: Domain
  estimateMin: number
  originalEstimateMin: number
  priority: Priority
  planDate?: string
  hiddenUntil?: string
  /** A moment to be reminded, on the phone's clock: 2026-11-30T07:00. Not a due date. */
  remindAt?: string
  /** A repeating task's notification: the time of day it comes on each due day, 07:00. None is off. */
  notifyAt?: string
  /** Tasks have no energy (issue #36). One saved before then may still carry it; nothing reads or writes it. */
  energy?: unknown
  place?: Place[]
  /** Places of his own it can be done at as well (issue #82), by id (`SavedPlace` in domain/places). */
  spots?: string[]
  storeType?: StoreType
  /** Every store an item to buy could come from, when there is more than one. `storeType` is the first of them. */
  stores?: StoreType[]
  /** An online item that was ordered and has not arrived yet. Arrived is `completed`. */
  ordered?: boolean
  recurrence?: Recurrence
  /** For `every`: the days between. */
  repeatEvery?: number
  /** For `days`: the weekdays it is due on, 0 for sunday. */
  repeatOn?: number[]
  /** The day the rule it has now began. */
  repeatFrom?: string
  /** The days a repeating task was done, kept 400 days. Its streak is counted from them. */
  doneDays?: string[]
  /** The streak and freezes held when its rule was last changed; counting carries on from them. */
  streakCarry?: { streak: number; freezes: number }
  /** When a repeating task was last changed here, for the account's record of it. */
  changedAt?: string
  timeWindow?: TimeWindow
  lastCompletedDate?: string
  metadataComplete?: boolean
  triageForTaskId?: string
  pinned: boolean
  carries: number
  projectId?: string
  kind?: Kind
  mode?: Mode
}

export type Task = ProviderTask & TaskMeta

export type PersonalNowInput = {
  today: string
  availableMin: number
  weeklyCapacityMin: number
  place: Place
  /** The saved place he is at (issue #82), and the places there are. */
  spot?: string
  known?: { id: string; name: string; wifi: string }[]
}

export type NowInput = PersonalNowInput & {
  domain: Domain
}

export type Plan = {
  tasks: Task[]
  totalMin: number
  availableMin: number
}

export type Revision = {
  on: string
  field: 'hours' | 'date' | 'ceiling'
  from: string | number
  to: string | number
  why?: string
}

export type Goal = {
  id: string
  domain: Domain
  horizon: Horizon
  parentId?: string
  title: string
  season?: Season
  funded: boolean
  status: 'active' | 'met' | 'abandoned'
  hoursCommitted?: number
  targetDate?: string
  committedOn?: string
  shape?: GoalShape
  scheduledOn?: string
  calendarEventId?: string
  revisions: Revision[]
  /** Issue #44, a goal planned from his own words (`src/goals/`): what he wrote, as he wrote it. */
  ask?: string
  /** The slice its dashboard sits under. */
  area?: LifeDomain
  /** The project its steps and logged hours are kept on. */
  projectId?: string
  /** Where its work is done: a goal done at home is offered only there. */
  where?: Place
  /** Its dashboard, from the widget catalog. */
  dashboard?: DashboardConfig
  /** The day it was finished. */
  metOn?: string
}

export type Project = {
  id: string
  domain: Domain
  goalId?: string
  title: string
  estimateMin?: number
  status: 'active' | 'done' | 'parked'
  rhythm: Rhythm
  drive: Drive
  minBlockMin?: number
  dormantSeasons?: Season[]
  mode: Mode
  servesDomain?: LifeDomain
  /** An ongoing area that keeps getting new work: marking it done keeps everything, and it can be reopened (`src/domain/standing.ts`). */
  standing?: boolean
  /** The project this one was split off from (`src/domain/projectPlan.ts`). */
  parentId?: string
}

export type ActivityKind = 'task-progress' | 'task-completed' | 'strategic' | 'maintenance-block' | 'practice' | 'connection'

export type Activity = {
  id: string
  domain: Domain
  kind: ActivityKind
  taskId?: string
  projectId?: string
  lane?: 'email' | 'strategic' | 'project' | 'admin'
  mode?: Mode
  occurredAt: string
  estimateDeltaMin?: number
  minutes?: number
  note?: string
  withPeople?: string[]
}

export type Habit = {
  id: string
  domain: Domain
  title: string
  cadence: { unit: 'day' | 'week' | 'month'; interval: number }
  estimateMin: number
  startedOn: string
  countsTowardStreak: boolean
  timeWindow: TimeWindow
  parts: HabitPart[]
}

export type HabitPart = {
  id: string
  title: string
  intervalDays: number
}

export type HabitEntry = {
  habitId: string
  date: string
  completedPartIds: string[]
}

export type Delegation = {
  id: string
  domain: Domain
  title: string
  assignee: string
  askedOn: string
  theirCommittedDate?: string
  checkBackOn: string
  status: 'asked' | 'in-progress' | 'blocked' | 'delivered'
  link?: string
}

export type TravelWindow = {
  id: string
  domain: Domain
  start: string
  end: string
  capacityFactor: number
  label: string
}

export type Band = 'wide' | 'fragmented' | 'thin'

export type DayPlan = {
  date: string
  availableMin: number
  longestRunMin: number
  overrideMin?: number
  band: Band
  modeCandidate?: Mode
}

export type WeekShape = {
  weekStart: string
  domain: Domain
  days: DayPlan[]
}

export type DayOverride = {
  date: string
  domain: Domain
  kind: 'floor' | 'held'
  minutes?: number
  nominatedProjectId?: string
  note?: string
  calendarEventId?: string
}

export type Commitment = {
  weekStart: string
  domain: Domain
  targetMin: number
  strategicMin: number
  habitDaysRequired: number
  maintenance: { lane: string; minMin: number }[]
  halfTargetMin: number
  ceilingMin: number
  paidAt?: string
}

export type PersonRef = {
  id: string
  displayName: string
  lastSeenOn?: string
  /** The slice of connection they were last seen under. */
  part?: 'romantic' | 'friends' | 'family'
}

export type RestCheckIn = {
  id: string
  periodStart: string
  periodEnd: string
  rating: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  journal?: string
  createdAt: string
  revisedAt?: string
}

export type { MoneySnapshot } from './money'
