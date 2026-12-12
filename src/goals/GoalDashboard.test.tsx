import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { emptyProductState, type ProductState } from '../productState'
import { GoalDashboard, GoalDashboards } from './GoalDashboard'
import { GoalInterview } from './GoalInterview'
import { withGoalDone, withGoalEstimate, withGoalHours, withPlannedGoal } from './goalData'

function planned(): ProductState {
  let n = 0
  const state = withPlannedGoal(emptyProductState, { title: 'entryway mvp', steps: [{ title: 'buy hooks', minutes: 30 }, { title: 'mount shelf', minutes: 210 }], shape: 'pace', where: 'home' }, { ask: 'entryway', area: 'projects', shape: 'pace', day: '2027-01-02', today: '2026-12-12', goalId: 'g', projectId: 'p', newId: () => `s${++n}` })
  return withGoalHours(state, 'g', 60, '2026-12-13T10:00:00', 'a1')
}

it('draws a goal dashboard from its config: the hours chart, the log buttons, days left, the steps and the wrench', () => {
  const product = planned()
  const page = renderToStaticMarkup(<GoalDashboard goal={product.goals[0]} product={product} today="2026-12-20" onProduct={() => {}} />)
  expect(page).toContain('<h2>entryway mvp</h2>')
  expect(page).toContain('aria-label="settings for entryway mvp"')
  expect(page).toContain('aria-label="1h of 4h"')
  expect(page).toContain('1h of 4h')
  expect(page).toContain('3h')
  expect(page).toContain('>+30m</button>')
  expect(page).toContain('>+1h</button>')
  expect(page).toContain('13 days left')
  expect(page).toContain('mount shelf')
  expect(page).toContain('3h 30m')
  expect(page).not.toContain('goal-line-original')
  expect(page).not.toContain('first estimate')
})

it('keeps the first goal line on the chart once the estimate is raised', () => {
  const product = withGoalEstimate(planned(), 'g', 6, '2026-12-18')
  const page = renderToStaticMarkup(<GoalDashboard goal={product.goals[0]} product={product} today="2026-12-20" onProduct={() => {}} />)
  expect(page).toContain('goal-line-original')
  expect(page).toContain('class="goal-line"')
  expect(page).toContain('first estimate')
  expect(page).toContain('1h of 6h')
})

it('lists a finished goal under its slice with how many days early', () => {
  const product = withGoalDone(planned(), 'g', '2026-12-29')
  const page = renderToStaticMarkup(<GoalDashboards area="projects" product={product} today="2026-12-30" onProduct={() => {}} />)
  expect(page).toContain('<h2>finished goals</h2>')
  expect(page).toContain('4 days early')
  expect(page).not.toContain('settings for')
  expect(renderToStaticMarkup(<GoalDashboards area="mind" product={product} today="2026-12-30" onProduct={() => {}} />)).toBe('')
})

it('starts a goal from free text and shows the plan to check, in lowercase', () => {
  const start = renderToStaticMarkup(<GoalInterview today="2026-12-14" onProduct={() => {}} />)
  expect(start).toContain('<h2>new goal</h2>')
  expect(start).toContain('<textarea')
  expect(start).toContain('>plan it</button>')
  const plan = renderToStaticMarkup(<GoalInterview today="2026-12-14" onProduct={() => {}} initial={{ ask: 'finish the entryway', stage: { kind: 'plan', plan: { title: 'entryway mvp', steps: [{ title: 'buy hooks', minutes: 30 }, { title: 'mount shelf', minutes: 210 }], shape: 'block', where: 'home' } } }} />)
  expect(plan).toContain('value="entryway mvp"')
  expect(plan).toContain('value="3h 30m"')
  expect(plan).toContain('4h')
  expect(plan).toContain('one sitting')
  expect(plan).toContain('a bit at a time')
  expect(plan).toContain('at home')
  expect(plan).toContain('value="2026-12-15"')
  expect(plan).toContain('free from 17:00')
  expect(plan).toContain('>add goal</button>')
  const questions = renderToStaticMarkup(<GoalInterview today="2026-12-14" onProduct={() => {}} initial={{ ask: 'finish the entryway', stage: { kind: 'questions', questions: ['What does done look like?'] } }} />)
  expect(questions).toContain('what does done look like?')
  expect(questions).toContain('>next</button>')
})
