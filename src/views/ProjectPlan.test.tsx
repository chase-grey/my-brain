import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ProjectStep } from '../domain/projectSteps'
import type { Project } from '../domain/types'
import { emptyProductState } from '../productState'
import { ProjectDumpSheet, ProjectGuide } from './ProjectPlan'
import { ProjectSheet } from './ProjectSheet'

const project = (id: string, extra: Partial<Project> = {}): Project => ({ id, domain: 'personal', title: id, status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'general', servesDomain: 'projects', ...extra })
const step = (id: string, projectId: string, estimateMin: number, done = false): ProjectStep => ({ id, projectId, title: id, estimateMin, ...(done ? { doneAt: '2026-12-12T10:00:00.000Z' } : {}) })

it('opens the brain dump on one box for every project, in lowercase', () => {
  const page = renderToStaticMarkup(<ProjectDumpSheet product={emptyProductState} today="2026-12-12" onProduct={() => {}} onClose={() => {}} />)
  expect(page).toContain('aria-label="brain dump"')
  expect(page).toContain('<textarea')
  expect(page).toContain('placeholder="one a line"')
  expect(page).toContain('>next</button>')
})

it('goes through a project with its steps and times, its sub-projects and its goals, and says which of the dump it is', () => {
  const parent = project('basement')
  const sub = project('drywall', { parentId: 'basement' })
  const product = { ...emptyProductState, projects: [parent, sub], projectSteps: [step('hang sheets', 'drywall', 90)], projectGoals: [{ id: 'g', projectId: 'drywall', title: 'ready to paint', by: '2027-01-15' }] }
  const page = renderToStaticMarkup(<ProjectGuide project={sub} product={product} today="2026-12-12" place={2} count={3} onProduct={() => {}} onSubProject={() => {}} />)
  expect(page).toContain('2 of 3 · in basement')
  expect(page).toContain('<h3>steps</h3>')
  expect(page).toContain('hang sheets')
  expect(page).toContain('1h 30m')
  expect(page).toContain('<h3>sub-projects</h3>')
  expect(page).toContain('<h3>goals</h3>')
  expect(page).toContain('ready to paint')
  expect(page).toContain('aria-label="goal"')
  expect(page).not.toContain('big one')
})

it('offers a split once a project is big', () => {
  const big = project('house')
  const steps = Array.from({ length: 6 }, (_, index) => step(`s${index}`, 'house', 60))
  const page = renderToStaticMarkup(<ProjectGuide project={big} product={{ ...emptyProductState, projects: [big], projectSteps: steps }} today="2026-12-12" place={1} count={1} onProduct={() => {}} onSubProject={() => {}} />)
  expect(page).toContain('big one · split some off')
})

it('shows a project\'s sub-projects, goals and how far along it is on its sheet', () => {
  const parent = project('basement')
  const sub = project('drywall', { parentId: 'basement' })
  const product = { ...emptyProductState, projects: [parent, sub], projectSteps: [step('frame', 'basement', 60, true), step('hang', 'drywall', 60)], projectGoals: [{ id: 'g', projectId: 'basement', title: 'finished by spring' }] }
  const page = renderToStaticMarkup(<ProjectSheet project={parent} product={product} tasks={[]} today="2026-12-12" canBlock={false}
    onProduct={() => {}} onBlock={async () => {}} onUnblock={() => {}} onDone={() => {}} onProject={() => {}} onClose={() => {}} />)
  expect(page).toContain('drywall')
  expect(page).toContain('finished by spring')
  // steps 1, goals 0, the sub-project 0
  expect(page).toContain('33% done')
})
