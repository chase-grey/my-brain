// What a goal's dashboard is bound to (issue #44): its logged hours, its estimate and how that moved, its steps and
// its day, all worked out here from what the app keeps. The model never sees or writes these numbers.

import { goalHoursDone } from '../domain/goals'
import { openSteps, stepsOf, withoutOpenSteps, type ProjectStep } from '../domain/projectSteps'
import type { Activity, Goal, LifeDomain, Place, Project } from '../domain/types'
import { dashboardFor } from './catalog'
import { planMinutes, type GoalPlan } from './interview'

type GoalState = { goals: Goal[]; projects: Project[]; projectSteps: ProjectStep[]; activities: Activity[] }

const DAY_MS = 86_400_000
const dayNumber = (day: string) => Math.round(new Date(`${day}T12:00:00Z`).getTime() / DAY_MS)
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from)

/** A goal planned from his words, with a dashboard: the ones this file is for. */
export const isPlannedGoal = (goal: Goal) => Boolean(goal.projectId)
/** The day a goal is meant to be done by: its target, or the day of its block. */
export const goalDay = (goal: Goal) => goal.shape === 'block' ? goal.scheduledOn ?? goal.targetDate : goal.targetDate

export type PlanChoice = { ask: string; area: LifeDomain; shape: Goal['shape']; day?: string; today: string; goalId: string; projectId: string; newId: () => string }

/**
 * Puts a plan down: a project in the goal's slice holding its steps, and the goal, with its estimate from the steps
 * and its dashboard. A block goal takes its day as the day it is scheduled for; a paced one as its target.
 */
export function withPlannedGoal<T extends GoalState>(state: T, plan: GoalPlan, choice: PlanChoice): T {
  const shape = choice.shape ?? plan.shape
  const day = choice.day || plan.by
  const project: Project = { id: choice.projectId, domain: 'personal', goalId: choice.goalId, title: plan.title, status: 'active', rhythm: shape === 'block' ? 'burst' : 'pace', drive: 'intrinsic', mode: 'general', servesDomain: choice.area }
  const steps: ProjectStep[] = plan.steps.map((step) => ({ id: choice.newId(), projectId: project.id, title: step.title, estimateMin: step.minutes }))
  const hoursCommitted = Math.round(planMinutes(plan) / 6) / 10
  const base: Goal = {
    id: choice.goalId, domain: 'personal', horizon: 'month', title: plan.title, funded: true, status: 'active', revisions: [], shape, committedOn: choice.today,
    hoursCommitted, ask: choice.ask, area: choice.area, projectId: project.id, ...(plan.where ? { where: plan.where } : {}),
    ...(day ? shape === 'block' ? { scheduledOn: day } : { targetDate: day } : {}),
  }
  const goal: Goal = { ...base, dashboard: dashboardFor(base, steps.length) }
  return { ...state, goals: [...state.goals, goal], projects: [...state.projects, project], projectSteps: [...state.projectSteps, ...steps] }
}

export type EstimateChange = { on: string; from: number; to: number }

export type GoalSeries = {
  /** Hours logged and ticked off since the goal was set. */
  done: number
  /** The estimate it was set with, and the one it stands at. */
  original: number
  estimate: number
  left: number
  changes: EstimateChange[]
  start?: string
  end?: string
  /** Hours done by each day there was any, oldest first, running. */
  points: { day: string; hours: number }[]
}

/** What the hours chart and its numbers read. */
export function goalSeries(goal: Goal, state: Pick<GoalState, 'projects' | 'activities'>): GoalSeries {
  const changes = goal.revisions.flatMap((item): EstimateChange[] => item.field === 'hours' ? [{ on: item.on, from: Number(item.from) || 0, to: Number(item.to) || 0 }] : [])
  const estimate = goal.hoursCommitted ?? 0
  const original = changes.length ? changes[0].from : estimate
  const projectIds = new Set(state.projects.filter((project) => project.goalId === goal.id).map((project) => project.id))
  const byDay = new Map<string, number>()
  for (const activity of state.activities) {
    if (activity.domain !== goal.domain || !activity.projectId || !projectIds.has(activity.projectId)) continue
    const day = new Date(activity.occurredAt).toLocaleDateString('en-CA')
    if (goal.committedOn && day < goal.committedOn) continue
    byDay.set(day, (byDay.get(day) ?? 0) + (activity.estimateDeltaMin ?? activity.minutes ?? 0))
  }
  let running = 0
  const points = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, minutes]) => ({ day, hours: Math.round((running += minutes) / 6) / 10 }))
  const done = goalHoursDone(goal, state.projects, state.activities)
  return { done, original, estimate, left: Math.max(0, Math.round((estimate - done) * 10) / 10), changes, start: goal.committedOn, end: goalDay(goal), points }
}

/** Logs time to a goal's project, as the quick button on its dashboard does. */
export function withGoalHours<T extends GoalState>(state: T, goalId: string, minutes: number, at: string, id: string): T {
  const goal = state.goals.find((item) => item.id === goalId)
  const project = goal && state.projects.find((item) => item.id === goal.projectId)
  if (!goal || !project || !(minutes > 0)) return state
  return { ...state, activities: [...state.activities, { id, domain: goal.domain, kind: 'task-progress', projectId: project.id, mode: project.mode, occurredAt: at, minutes: Math.round(minutes) }] }
}

/**
 * Sets a new estimate from the wrench. The change is kept as a revision, so the chart keeps the first goal line beside
 * the new one. The dashboard stays as it was: a new estimate is not a new goal.
 */
export function withGoalEstimate<T extends GoalState>(state: T, goalId: string, hours: number, today: string): T {
  const goal = state.goals.find((item) => item.id === goalId)
  if (!goal || !Number.isFinite(hours) || hours <= 0) return state
  const to = Math.round(hours * 10) / 10
  if (to === goal.hoursCommitted) return state
  const updated: Goal = { ...goal, hoursCommitted: to, revisions: [...goal.revisions, { on: today, field: 'hours', from: goal.hoursCommitted ?? 0, to }] }
  return { ...state, goals: state.goals.map((item) => item.id === goalId ? updated : item) }
}

/** Moves the goal's day from the wrench, kept as a revision as well. */
export function withGoalDay<T extends GoalState>(state: T, goalId: string, day: string, today: string): T {
  const goal = state.goals.find((item) => item.id === goalId)
  if (!goal || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day === goalDay(goal)) return state
  const from = goalDay(goal) ?? ''
  const updated: Goal = { ...goal, ...(goal.shape === 'block' ? { scheduledOn: day } : { targetDate: day }), revisions: [...goal.revisions, { on: today, field: 'date', from, to: day }] }
  return { ...state, goals: state.goals.map((item) => item.id === goalId ? updated : item) }
}

/** Finishes a goal: met today, its project done, and the steps it never got to dropped, as for any finished project. */
export function withGoalDone<T extends GoalState>(state: T, goalId: string, today: string): T {
  const goal = state.goals.find((item) => item.id === goalId)
  if (!goal || goal.status !== 'active') return state
  const done = { ...state, goals: state.goals.map((item) => item.id === goalId ? { ...item, status: 'met' as const, metOn: today } : item), projects: state.projects.map((project) => project.id === goal.projectId ? { ...project, status: 'done' as const } : project) }
  return goal.projectId ? withoutOpenSteps(done, goal.projectId) : done
}

/** How many days early a goal was finished; nothing when it was on its day or late, or had no day. */
export function daysEarly(goal: Goal): number | undefined {
  const day = goalDay(goal)
  if (!goal.metOn || !day) return undefined
  const early = daysBetween(goal.metOn, day)
  return early > 0 ? early : undefined
}

/** "3 days early", or "done" when it was not early. */
export function finishedLine(goal: Goal): string {
  const early = daysEarly(goal)
  return early ? `${early} ${early === 1 ? 'day' : 'days'} early` : 'done'
}

/** The planned goals of a slice: still going, and finished. */
export function goalsOfSlice(goals: Goal[], area: LifeDomain): { active: Goal[]; finished: Goal[] } {
  const own = goals.filter((goal) => isPlannedGoal(goal) && goal.domain === 'personal' && goal.area === area)
  return { active: own.filter((goal) => goal.status === 'active'), finished: own.filter((goal) => goal.status === 'met').sort((a, b) => (b.metOn ?? '').localeCompare(a.metOn ?? '')) }
}

/** Where a goal's work is done; one that does not say is done at home. */
const placeOf = (goal: Goal): Place => goal.where ?? 'home'

/**
 * Whether a project's steps are offered where he is, under `i have extra time`: the project of a planned goal only
 * at its place, every other project as before.
 */
export function projectOfferedHere(project: Project, goals: Goal[], place: Place): boolean {
  const goal = goals.find((item) => item.status === 'active' && isPlannedGoal(item) && item.projectId === project.id)
  return !goal || placeOf(goal) === place
}

export type GoalDue = { goal: Goal; project: Project; leftMin: number; day: string }

/**
 * The paced goals in their last week (seven days to their date, the date too), with work left. They are on today
 * whenever he is at their place.
 */
export function goalsInLastWeek(state: Pick<GoalState, 'goals' | 'projects' | 'projectSteps'>, today: string, place: Place): GoalDue[] {
  return state.goals.flatMap((goal) => {
    if (goal.status !== 'active' || !isPlannedGoal(goal) || goal.shape === 'block' || !goal.targetDate || placeOf(goal) !== place) return []
    const left = daysBetween(today, goal.targetDate)
    const project = state.projects.find((item) => item.id === goal.projectId && item.status === 'active')
    if (left < 0 || left > 7 || !project) return []
    const leftMin = openSteps(state, project.id).reduce((sum, step) => sum + step.estimateMin, 0)
    return leftMin > 0 ? [{ goal, project, leftMin, day: goal.targetDate }] : []
  })
}

/** The steps of a planned goal, open first. */
export const goalSteps = (state: Pick<GoalState, 'projectSteps'>, goal: Goal): ProjectStep[] => {
  const steps = goal.projectId ? stepsOf(state, goal.projectId) : []
  return [...steps.filter((step) => !step.doneAt), ...steps.filter((step) => step.doneAt)]
}

/** How long a finished goal keeps lifting its slice. */
export const FINISHED_LIFT_DAYS = 28

/**
 * What finished goals add to a slice: a full mark while one was finished in the last 28 days, so finishing a goal
 * raises the slice. Undefined when none was.
 */
export function finishedGoalsLift(goals: Goal[], area: LifeDomain, today: string): number | undefined {
  const recent = goals.filter((goal) => isPlannedGoal(goal) && goal.area === area && goal.status === 'met' && goal.metOn && daysBetween(goal.metOn, today) < FINISHED_LIFT_DAYS)
  return recent.length ? 1 : undefined
}
