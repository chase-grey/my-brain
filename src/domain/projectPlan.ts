// Planning projects (issue #88): every project put down at once in free text, then each one gone through in turn,
// given its steps with their lengths, split into sub-projects when it is big, and given goals. How far along the
// steps, sub-projects and goals are is what the projects slice fills from, beside his answers and challenges.

import { stepsOf, type StepFields, type ProjectStep } from './projectSteps'
import { isListedProject } from './standing'
import type { Project } from './types'

/** Something a project is for, ticked when it is reached. */
export type ProjectGoal = {
  id: string
  projectId: string
  title: string
  /** The day it is meant for, when he gives one. */
  by?: string
  /** The day it was reached. */
  metOn?: string
}

export type GoalFields = { projectGoals?: ProjectGoal[] }
type WithPlan = StepFields & GoalFields & { projects: Project[] }

/** A project with this many steps still open, or this much time, is offered a split. */
export const SPLIT_STEPS = 6
export const SPLIT_MIN = 8 * 60

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The projects in a brain dump: one a line, with any bullet, number or box in front taken off. A dump typed as one
 * line is split at commas and semicolons instead. The same name twice is one project.
 */
export function splitDump(text: string): string[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const pieces = lines.length === 1 ? lines[0].split(/[;,]/) : lines
  const titles: string[] = []
  for (const piece of pieces) {
    const title = piece.trim().replace(/^(?:[-*•·]+|\d+[.)]|\[[ xX]?\])\s*/, '').replace(/^\[[ xX]?\]\s*/, '').trim()
    if (title && !titles.some((item) => sameTitle(item, title))) titles.push(title)
  }
  return titles
}

export type DumpEntry = { id: string; title: string; isNew: boolean }

/** What each name in a dump becomes: the personal project still on the lists by that name, or a new one. */
export function dumpEntries(projects: Project[], titles: string[], newId: () => string): DumpEntry[] {
  return titles.map((title) => {
    const known = projects.find((project) => project.domain === 'personal' && isListedProject(project) && sameTitle(project.title, title))
    return known ? { id: known.id, title: known.title, isNew: false } : { id: newId(), title, isNew: true }
  })
}

export const newPlanProject = (id: string, title: string, parentId?: string): Project => ({
  id, domain: 'personal', title: title.trim(), status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'general', servesDomain: 'projects', ...(parentId ? { parentId } : {}),
})

/** Adds the new projects of a dump. One that is already there by its id is left alone. */
export function withDumpedProjects<T extends { projects: Project[] }>(state: T, entries: DumpEntry[]): T {
  const added = entries.filter((entry) => entry.isNew && !state.projects.some((project) => project.id === entry.id)).map((entry) => newPlanProject(entry.id, entry.title))
  return added.length ? { ...state, projects: [...state.projects, ...added] } : state
}

/** Splits a sub-project off a project. It is personal and in the projects slice, as its parent is. */
export function withSubProject<T extends { projects: Project[] }>(state: T, parentId: string, title: string, id: string): T {
  const parent = state.projects.find((project) => project.id === parentId)
  if (!parent || !title.trim()) return state
  return { ...state, projects: [...state.projects, { ...newPlanProject(id, title, parentId), domain: parent.domain }] }
}

/** The sub-projects of a project still on the lists. */
export const subProjects = (projects: Project[], parentId: string): Project[] => projects.filter((project) => project.parentId === parentId && isListedProject(project))

export const goalsOf = (state: GoalFields, projectId: string): ProjectGoal[] => (state.projectGoals ?? []).filter((goal) => goal.projectId === projectId)

export function withProjectGoal<T extends GoalFields>(state: T, goal: ProjectGoal): T {
  const goals = state.projectGoals ?? []
  const exists = goals.some((item) => item.id === goal.id)
  return { ...state, projectGoals: exists ? goals.map((item) => item.id === goal.id ? goal : item) : [...goals, goal] }
}

/** Marks a goal reached today, or takes that back. */
export function withProjectGoalMet<T extends GoalFields>(state: T, id: string, today: string): T {
  return {
    ...state,
    projectGoals: (state.projectGoals ?? []).map((goal) => {
      if (goal.id !== id) return goal
      if (!goal.metOn) return { ...goal, metOn: today }
      const { metOn: _undone, ...rest } = goal
      return rest
    }),
  }
}

export function withoutProjectGoal<T extends GoalFields>(state: T, id: string): T {
  return { ...state, projectGoals: (state.projectGoals ?? []).filter((goal) => goal.id !== id) }
}

/** A project big enough to be offered a split: many steps still open, or a lot of time in them. */
export function suggestSplit(steps: ProjectStep[]): boolean {
  const open = steps.filter((step) => !step.doneAt)
  return open.length >= SPLIT_STEPS || open.reduce((sum, step) => sum + step.estimateMin, 0) >= SPLIT_MIN
}

/**
 * How far along a project is, 0 to 1: the time in its steps that is done, the share of its goals reached, and how
 * far along its sub-projects are, each part weighing the same. A sub-project with nothing in it yet counts as not
 * started, and one that is finished as done. Left out for a project with none of the three.
 */
export function projectProgress(project: Project, state: WithPlan, seen: Set<string> = new Set()): number | undefined {
  if (seen.has(project.id)) return undefined
  seen.add(project.id)
  const parts: number[] = []
  const steps = stepsOf(state, project.id)
  const total = steps.reduce((sum, step) => sum + step.estimateMin, 0)
  if (steps.length) parts.push(total > 0 ? steps.filter((step) => step.doneAt).reduce((sum, step) => sum + step.estimateMin, 0) / total : 0)
  const goals = goalsOf(state, project.id)
  if (goals.length) parts.push(goals.filter((goal) => goal.metOn).length / goals.length)
  const children = state.projects.filter((item) => item.parentId === project.id && item.status !== 'parked')
  if (children.length) {
    const each = children.map((child) => child.status === 'done' && !child.standing ? 1 : projectProgress(child, state, seen) ?? 0)
    parts.push(each.reduce((sum, value) => sum + value, 0) / each.length)
  }
  return parts.length ? parts.reduce((sum, value) => sum + value, 0) / parts.length : undefined
}

/** A top-level personal project of the projects slice: a sub-project counts inside its parent. */
export const isSliceProject = (project: Project, projects: Project[]) =>
  project.domain === 'personal' && isListedProject(project) && (!project.servesDomain || project.servesDomain === 'projects')
  && !(project.parentId && projects.some((item) => item.id === project.parentId && isListedProject(item)))

/** What the projects slice's work reads: the average of how far along each of its projects is that has anything to go by. */
export function projectsWork(state: WithPlan): number | undefined {
  const each = state.projects.filter((project) => isSliceProject(project, state.projects)).flatMap((project) => projectProgress(project, state) ?? [])
  return each.length ? each.reduce((sum, value) => sum + value, 0) / each.length : undefined
}
