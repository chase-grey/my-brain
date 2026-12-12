import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ProjectStep } from '../domain/projectSteps'
import type { Project, Task } from '../domain/types'
import { emptyProductState, type ProductState } from '../productState'
import { ProjectSheet } from './ProjectSheet'

const build: Project = { id: 'p1', domain: 'personal', title: 'home build', status: 'active', rhythm: 'pace', drive: 'intrinsic', mode: 'build' }
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, taskId: id, domain: 'personal', title: id, completed: false, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, metadataComplete: true, projectId: 'p1', ...extra })
const product = { ...emptyProductState, projects: [build], projectSteps: [{ id: 's1', projectId: 'p1', title: 'pick tile', estimateMin: 60 }] }
const html = (tasks: Task[]) => renderToStaticMarkup(<ProjectSheet project={build} product={product} tasks={tasks} today="2026-11-25" canBlock={false}
  onProduct={() => {}} onTask={() => {}} onOpenTask={() => {}} onBlock={async () => {}} onUnblock={() => {}} onDone={() => {}} onClose={() => {}} />)

it('lists the project\'s tasks under its steps, each with its time, and counts them in what is left', () => {
  const page = html([task('order windows', { estimateMin: 45 }), task('fresh', { metadataComplete: false }), task('elsewhere', { projectId: 'p2' })])
  expect(page).toContain('<h3>tasks</h3>')
  expect(page).toContain('order windows')
  expect(page).toContain('new to sort')
  expect(page).not.toContain('elsewhere')
  expect(page.indexOf('pick tile')).toBeLessThan(page.indexOf('order windows'))
  expect(page.indexOf('order windows')).toBeLessThan(page.indexOf('fresh'))
  expect(page).toContain('2h 15m left')
})

it('draws no tasks list for a project with none', () => {
  expect(html([])).not.toContain('<h3>tasks</h3>')
})

const sheet = (project: Project, state: ProductState) => renderToStaticMarkup(<ProjectSheet project={project} product={state} tasks={[]} today="2026-11-25" canBlock={false}
  onProduct={() => {}} onTask={() => {}} onOpenTask={() => {}} onAddTask={() => {}} onBlock={async () => {}} onUnblock={() => {}} onDone={() => {}} onReopen={() => {}} onClose={() => {}} />)

it('shows a standing project that is done as done, with reopen one tap away and its past work kept', () => {
  const yard: Project = { ...build, id: 'yard', title: 'yard', standing: true, status: 'done' }
  const finished: ProjectStep[] = [{ id: 's9', projectId: 'yard', title: 'rake', estimateMin: 30, doneAt: '2026-11-20T10:00:00.000Z' }]
  const page = sheet(yard, { ...emptyProductState, projects: [yard], projectSteps: finished })
  expect(page).toContain('aria-label="status">done</p>')
  expect(page).toContain('>reopen</button>')
  expect(page).not.toContain('>mark done</button>')
  expect(page).toContain('aria-label="nothing left"')
  expect(page).toContain('1 done')
  expect(page).toContain('aria-label="step"')
})

it('shows an open standing project as open, with mark done', () => {
  const yard: Project = { ...build, id: 'yard', title: 'yard', standing: true }
  const page = sheet(yard, { ...emptyProductState, projects: [yard] })
  expect(page).toContain('aria-label="status">open</p>')
  expect(page).toContain('>mark done</button>')
  expect(page).not.toContain('>reopen</button>')
})

it('gives a one-off project no status line', () => {
  const page = sheet(build, product)
  expect(page).not.toContain('aria-label="status"')
  expect(page).not.toContain('>reopen</button>')
})
