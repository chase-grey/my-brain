// Standing projects (issue #89): an ongoing area that keeps getting small pieces of work. It reads done while
// nothing is left, is reopened with one tap or by adding to it, and keeps all its work, past and future, together.
// Done never archives it: it stays on the lists and in the projects slice, saying whether it is open or done.

import { withoutOpenSteps, type StepFields } from './projectSteps'
import type { Project } from './types'

type WithProjects = StepFields & { projects: Project[] }

/** A project that is still on the lists: open, or standing and done. */
export const isListedProject = (project: Project) => project.status === 'active' || (project.standing === true && project.status === 'done')

/** A standing project that is done, waiting to be reopened. */
export const isRestingProject = (project: Project) => project.standing === true && project.status === 'done'

/** `open` or `done`, said only of a standing project. */
export const standingLabel = (project: Project) => project.standing ? project.status === 'done' ? 'done' : 'open' : undefined

/**
 * Marks a project done. A one-off gives up the steps it never got to; a standing one keeps every step, done or
 * not, since it will be reopened and its work stays with it.
 */
export function withProjectDone<T extends WithProjects>(state: T, id: string): T {
  const project = state.projects.find((item) => item.id === id)
  if (!project) return state
  const next = { ...state, projects: state.projects.map((item) => item.id === id ? { ...item, status: 'done' as const } : item) }
  return project.standing ? next : withoutOpenSteps(next, id)
}

/** Opens a standing project that was done again, to take new work. Anything else is left as it is. */
export function withProjectReopened<T extends WithProjects>(state: T, id: string): T {
  if (!state.projects.some((item) => item.id === id && isRestingProject(item))) return state
  return { ...state, projects: state.projects.map((item) => item.id === id ? { ...item, status: 'active' as const } : item) }
}

/** Makes a project standing or a one-off. */
export function withStanding<T extends WithProjects>(state: T, id: string, standing: boolean): T {
  return { ...state, projects: state.projects.map((item) => item.id === id ? { ...item, standing: standing || undefined } : item) }
}
