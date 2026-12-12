import { describe, expect, it } from 'vitest'
import { areaReading, emptyAreaFields, thingsOf } from './areas'
import {
  dumpEntries, goalsOf, projectProgress, projectsWork, splitDump, subProjects, suggestSplit, withDumpedProjects, withProjectGoal, withProjectGoalMet, withSubProject, withoutProjectGoal,
  type ProjectGoal,
} from './projectPlan'
import type { ProjectStep } from './projectSteps'
import type { Project } from './types'
import { emptyProductState, scopeProductState } from '../productState'

const today = '2026-12-12'
const project = (id: string, extra: Partial<Project> = {}): Project => ({ id, domain: 'personal', title: id, status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'general', servesDomain: 'projects', ...extra })
const step = (id: string, projectId: string, estimateMin: number, done = false): ProjectStep => ({ id, projectId, title: id, estimateMin, ...(done ? { doneAt: `${today}T10:00:00.000Z` } : {}) })
const goal = (id: string, projectId: string, met = false): ProjectGoal => ({ id, projectId, title: id, ...(met ? { metOn: today } : {}) })
let counter = 0
const ids = () => `new-${++counter}`

describe('the projects brain dump', () => {
  it('takes one project a line, with bullets, numbers and boxes taken off and the same name once', () => {
    expect(splitDump('- basement\n* Garden beds\n\n2. bike\n- [ ] Basement\n[x] website')).toEqual(['basement', 'Garden beds', 'bike', 'website'])
  })

  it('splits a dump typed on one line at commas and semicolons', () => {
    expect(splitDump('basement, garden; bike')).toEqual(['basement', 'garden', 'bike'])
    expect(splitDump('   ')).toEqual([])
  })

  it('makes a project of each new name, and goes through one already there by its name instead of making it twice', () => {
    const basement = project('p1', { title: 'Basement' })
    const entries = dumpEntries([basement], ['basement', 'garden'], ids)
    expect(entries[0]).toEqual({ id: 'p1', title: 'Basement', isNew: false })
    expect(entries[1]).toMatchObject({ title: 'garden', isNew: true })
    const state = withDumpedProjects({ ...emptyProductState, projects: [basement] }, entries)
    expect(state.projects.map((item) => item.title)).toEqual(['Basement', 'garden'])
    expect(state.projects[1]).toMatchObject({ domain: 'personal', status: 'active', servesDomain: 'projects' })
    expect(withDumpedProjects(state, entries)).toBe(state)
  })
})

describe('sub-projects and goals', () => {
  it('splits a sub-project off a project, in its space, and it is part of the parent rather than a project of the slice', () => {
    const state = withSubProject({ ...emptyProductState, projects: [project('p1')] }, 'p1', 'drywall', 'p2')
    expect(subProjects(state.projects, 'p1').map((item) => item.title)).toEqual(['drywall'])
    expect(state.projects[1]).toMatchObject({ parentId: 'p1', domain: 'personal' })
    expect(thingsOf('projects', emptyAreaFields, state.projects).map((item) => item.title)).toEqual(['p1'])
    expect(withSubProject(state, 'p1', '  ', 'p3')).toBe(state)
  })

  it('offers a split for a project with many steps or a lot of time in them', () => {
    expect(suggestSplit([step('a', 'p', 60), step('b', 'p', 60)])).toBe(false)
    expect(suggestSplit(Array.from({ length: 6 }, (_, index) => step(`s${index}`, 'p', 15)))).toBe(true)
    expect(suggestSplit([step('a', 'p', 300), step('b', 'p', 180)])).toBe(true)
    expect(suggestSplit([step('a', 'p', 300, true), step('b', 'p', 180)])).toBe(false)
  })

  it('keeps goals on a project, ticks them reached and back, and lets them go', () => {
    let state = withProjectGoal({ ...emptyProductState }, goal('g1', 'p1'))
    state = withProjectGoalMet(state, 'g1', today)
    expect(goalsOf(state, 'p1')[0].metOn).toBe(today)
    state = withProjectGoalMet(state, 'g1', today)
    expect(goalsOf(state, 'p1')[0].metOn).toBeUndefined()
    expect(goalsOf(withoutProjectGoal(state, 'g1'), 'p1')).toEqual([])
  })

  it('keeps a space\'s goals with its projects', () => {
    const state = { ...emptyProductState, projects: [project('p1'), project('w1', { domain: 'work' })], projectGoals: [goal('g1', 'p1'), goal('g2', 'w1')] }
    expect(scopeProductState(state, 'personal').projectGoals?.map((item) => item.id)).toEqual(['g1'])
  })
})

describe('how far along a project is', () => {
  it('reads the time in its steps that is done, the goals reached and its sub-projects, each part the same', () => {
    const projects = [project('p1'), project('p2', { parentId: 'p1' })]
    const state = {
      projects,
      projectSteps: [step('a', 'p1', 90, true), step('b', 'p1', 30), step('c', 'p2', 60, true), step('d', 'p2', 60)],
      projectGoals: [goal('g1', 'p1', true), goal('g2', 'p1')],
    }
    // steps 0.75, goals 0.5, the sub-project 0.5
    expect(projectProgress(projects[0], state)).toBeCloseTo((0.75 + 0.5 + 0.5) / 3)
  })

  it('counts a sub-project with nothing in it as not started and a finished one as done, and a project with nothing as nothing', () => {
    const projects = [project('p1'), project('p2', { parentId: 'p1' }), project('p3', { parentId: 'p1', status: 'done' })]
    expect(projectProgress(projects[0], { projects, projectSteps: [] })).toBeCloseTo(0.5)
    expect(projectProgress(project('lone'), { projects: [project('lone')], projectSteps: [] })).toBeUndefined()
  })

  it('does not go round a loop of projects that name each other', () => {
    const projects = [project('a', { parentId: 'b' }), project('b', { parentId: 'a' })]
    expect(() => projectProgress(projects[0], { projects, projectSteps: [step('s', 'a', 30, true)] })).not.toThrow()
  })
})

describe('the projects slice', () => {
  const projects = [project('p1'), project('p2'), project('sub', { parentId: 'p1' })]
  const context = { projects, projectSteps: [step('a', 'p1', 60, true), step('b', 'sub', 60)], projectGoals: [goal('g', 'p2', true)] }

  it('fills from how far along its projects are, with no answer or challenge needed', () => {
    // p1: steps 1, sub 0 -> 0.5; p2: goals 1 -> 1
    expect(projectsWork(context)).toBeCloseTo(0.75)
    const reading = areaReading('projects', emptyAreaFields, today, context)
    expect(reading.work).toBeCloseTo(0.75)
    expect(reading.fill).toBeCloseTo(0.75)
  })

  it('weighs that work the same as the answers', () => {
    const answered = { ...emptyAreaFields, areaThings: [{ id: 'project:p1', area: 'projects' as const, title: 'p1', happy: 'not' as const, happyOn: today }] }
    expect(areaReading('projects', answered, today, context).fill).toBeCloseTo(0.75 / 2)
  })

  it('reads as before for projects with no steps, sub-projects or goals', () => {
    const reading = areaReading('projects', emptyAreaFields, today, { projects: [project('p1')] })
    expect(reading.work).toBeUndefined()
    expect(reading.fill).toBeUndefined()
  })

  it('moves when a step is ticked off', () => {
    const before = areaReading('projects', emptyAreaFields, today, { projects: [project('p1')], projectSteps: [step('a', 'p1', 30), step('b', 'p1', 30)] }).fill
    const after = areaReading('projects', emptyAreaFields, today, { projects: [project('p1')], projectSteps: [step('a', 'p1', 30, true), step('b', 'p1', 30)] }).fill
    expect(before).toBe(0)
    expect(after).toBeCloseTo(0.5)
  })
})
