import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Project, Task } from '../domain/types'
import { emptyProductState } from '../productState'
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
