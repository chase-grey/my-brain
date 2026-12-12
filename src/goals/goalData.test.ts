import { expect, it } from 'vitest'
import { areaReading } from '../domain/areas'
import type { Goal } from '../domain/types'
import { emptyProductState, type ProductState } from '../productState'
import { daysEarly, finishedGoalsLift, finishedLine, goalSeries, goalsInLastWeek, goalsOfSlice, projectOfferedHere, withGoalDay, withGoalDone, withGoalEstimate, withGoalHours, withPlannedGoal } from './goalData'
import type { GoalPlan } from './interview'

const plan: GoalPlan = { title: 'entryway mvp', steps: [{ title: 'buy hooks', minutes: 30 }, { title: 'mount shelf', minutes: 120 }, { title: 'paint bench', minutes: 90 }], shape: 'pace', where: 'home' }

function planned(extra: Partial<Parameters<typeof withPlannedGoal>[2]> = {}): ProductState {
  let n = 0
  return withPlannedGoal(emptyProductState, plan, { ask: 'Finish the entryway', area: 'projects', shape: 'pace', day: '2027-01-02', today: '2026-12-12', goalId: 'g', projectId: 'p', newId: () => `s${++n}`, ...extra })
}

const goalIn = (state: ProductState) => state.goals.find((goal) => goal.id === 'g')!

it('puts a plan down as a goal with its project, steps, estimate and dashboard, in its slice', () => {
  const state = planned()
  const goal = goalIn(state)
  expect(goal).toMatchObject({ title: 'entryway mvp', ask: 'Finish the entryway', area: 'projects', shape: 'pace', targetDate: '2027-01-02', hoursCommitted: 4, projectId: 'p', where: 'home', status: 'active' })
  expect(goal.dashboard?.widgets.map((widget) => widget.type)).toEqual(['burnup', 'log', 'countdown', 'steps'])
  expect(state.projects).toEqual([expect.objectContaining({ id: 'p', goalId: 'g', servesDomain: 'projects', status: 'active' })])
  expect(state.projectSteps.map((step) => [step.title, step.estimateMin])).toEqual([['buy hooks', 30], ['mount shelf', 120], ['paint bench', 90]])
  expect(goalIn(planned({ shape: 'block', day: '2026-12-19' }))).toMatchObject({ shape: 'block', scheduledOn: '2026-12-19' })
})

it('logs hours to the goal from the quick button and charts them against the estimate', () => {
  const state = withGoalHours(withGoalHours(planned(), 'g', 60, '2026-12-13T10:00:00', 'a1'), 'g', 30, '2026-12-15T10:00:00', 'a2')
  const series = goalSeries(goalIn(state), state)
  expect(series).toMatchObject({ done: 1.5, estimate: 4, original: 4, left: 2.5, start: '2026-12-12', end: '2027-01-02', changes: [] })
  expect(series.points).toEqual([{ day: '2026-12-13', hours: 1 }, { day: '2026-12-15', hours: 1.5 }])
})

it('keeps the first estimate when the wrench raises it, so the chart shows both lines', () => {
  const state = withGoalEstimate(planned(), 'g', 6, '2026-12-20')
  const goal = goalIn(state)
  expect(goal.hoursCommitted).toBe(6)
  expect(goalSeries(goal, state)).toMatchObject({ original: 4, estimate: 6, changes: [{ on: '2026-12-20', from: 4, to: 6 }] })
  expect(goal.dashboard).toEqual(goalIn(planned()).dashboard)
  expect(withGoalEstimate(state, 'g', 6, '2026-12-21')).toBe(state)
  expect(goalIn(withGoalDay(state, 'g', '2027-01-09', '2026-12-20'))).toMatchObject({ targetDate: '2027-01-09', revisions: [expect.anything(), { field: 'date', from: '2027-01-02', to: '2027-01-09' }] })
})

it('finishes a goal: met, its project done, its open steps dropped, and how many days early', () => {
  const state = withGoalDone(planned(), 'g', '2026-12-29')
  const goal = goalIn(state)
  expect(goal).toMatchObject({ status: 'met', metOn: '2026-12-29' })
  expect(state.projects[0].status).toBe('done')
  expect(state.projectSteps).toEqual([])
  expect(daysEarly(goal)).toBe(4)
  expect(finishedLine(goal)).toBe('4 days early')
  expect(finishedLine({ ...goal, metOn: '2027-01-02' })).toBe('done')
  expect(finishedLine({ ...goal, metOn: '2027-01-01' })).toBe('1 day early')
  expect(goalsOfSlice(state.goals, 'projects')).toEqual({ active: [], finished: [goal] })
})

it('raises its slice once finished', () => {
  const state = withGoalDone(planned({ area: 'creativity' }), 'g', '2026-12-29')
  expect(areaReading('creativity', state, '2026-12-30').fill).toBeUndefined()
  expect(areaReading('creativity', state, '2026-12-30', { goals: state.goals }).fill).toBe(1)
  expect(finishedGoalsLift(state.goals, 'creativity', '2027-02-01')).toBeUndefined()
  expect(finishedGoalsLift(planned().goals, 'projects', '2026-12-30')).toBeUndefined()
})

it('offers a home goal under extra time only at home', () => {
  const state = planned()
  const project = state.projects[0]
  expect(projectOfferedHere(project, state.goals, 'home')).toBe(true)
  expect(projectOfferedHere(project, state.goals, 'out')).toBe(false)
  expect(projectOfferedHere({ ...project, id: 'other' }, state.goals, 'out')).toBe(true)
})

it('puts a paced goal on today in its last week, while at home', () => {
  const state = planned()
  expect(goalsInLastWeek(state, '2026-12-20', 'home')).toEqual([])
  expect(goalsInLastWeek(state, '2026-12-26', 'home')).toEqual([expect.objectContaining({ goal: goalIn(state), leftMin: 240, day: '2027-01-02' })])
  expect(goalsInLastWeek(state, '2027-01-02', 'home')).toHaveLength(1)
  expect(goalsInLastWeek(state, '2026-12-26', 'out')).toEqual([])
  expect(goalsInLastWeek(state, '2027-01-03', 'home')).toEqual([])
  expect(goalsInLastWeek(planned({ shape: 'block', day: '2026-12-27' }), '2026-12-26', 'home')).toEqual([])
  expect(goalsInLastWeek(withGoalDone(state, 'g', '2026-12-26'), '2026-12-26', 'home')).toEqual([])
})

it('leaves goals that were not planned alone', () => {
  const old: Goal = { id: 'old', domain: 'personal', horizon: 'season', title: 'read', funded: true, status: 'active', revisions: [], targetDate: '2026-12-28' }
  expect(goalsInLastWeek({ ...emptyProductState, goals: [old] }, '2026-12-26', 'home')).toEqual([])
  expect(goalsOfSlice([old], 'projects').active).toEqual([])
})
