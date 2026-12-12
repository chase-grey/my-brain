import { expect, it } from 'vitest'
import { thingsOf } from './areas'
import type { ProjectStep } from './projectSteps'
import { isListedProject, standingLabel, withProjectDone, withProjectReopened, withStanding } from './standing'
import type { Project } from './types'
import { emptyProductState, type ProductState } from '../productState'

const project = (id: string, extra: Partial<Project> = {}): Project => ({ id, domain: 'personal', title: id, status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'general', ...extra })
const steps: ProjectStep[] = [
  { id: 's1', projectId: 'yard', title: 'rake', estimateMin: 30, doneAt: '2026-12-01T10:00:00.000Z' },
  { id: 's2', projectId: 'yard', title: 'gutters', estimateMin: 45 },
]
const state = (projects: Project[]): ProductState => ({ ...emptyProductState, projects, projectSteps: steps })

it('marks a standing project done without losing any of its work', () => {
  const next = withProjectDone(state([project('yard', { standing: true })]), 'yard')
  expect(next.projects[0].status).toBe('done')
  expect(next.projectSteps.map((step) => step.id)).toEqual(['s1', 's2'])
  expect(isListedProject(next.projects[0])).toBe(true)
  expect(standingLabel(next.projects[0])).toBe('done')
})

it('still drops the open steps of a one-off project marked done, and takes it off the lists', () => {
  const next = withProjectDone(state([project('yard')]), 'yard')
  expect(next.projectSteps.map((step) => step.id)).toEqual(['s1'])
  expect(isListedProject(next.projects[0])).toBe(false)
  expect(standingLabel(next.projects[0])).toBeUndefined()
})

it('reopens a standing project that was done, with its past work still on it', () => {
  const done = withProjectDone(state([project('yard', { standing: true })]), 'yard')
  const open = withProjectReopened(done, 'yard')
  expect(open.projects[0].status).toBe('active')
  expect(standingLabel(open.projects[0])).toBe('open')
  expect(open.projectSteps).toHaveLength(2)
})

it('does not reopen a one-off project that was finished', () => {
  const done = withProjectDone(state([project('yard')]), 'yard')
  expect(withProjectReopened(done, 'yard')).toBe(done)
})

it('turns standing on and off', () => {
  const on = withStanding(state([project('yard')]), 'yard', true)
  expect(on.projects[0].standing).toBe(true)
  expect(withStanding(on, 'yard', false).projects[0].standing).toBeUndefined()
})

it('keeps a standing project in the projects slice while it is done, and not a finished one-off', () => {
  const projects = [project('yard', { standing: true, status: 'done' }), project('deck', { status: 'done' }), project('shed')]
  expect(thingsOf('projects', emptyProductState, projects).map((thing) => thing.title)).toEqual(['yard', 'shed'])
})
