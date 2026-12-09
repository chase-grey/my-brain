import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { buildNowPlan } from '../domain/personalNow'
import type { Task } from '../domain/types'
import { TodayView } from './TodayView'

const plan = { tasks: [], totalMin: 0, availableMin: 0 } as unknown as ReturnType<typeof buildNowPlan>
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, title: id, completed: false, taskId: id, domain: 'personal', estimateMin: 30, originalEstimateMin: 30, priority: 3,
  energy: 'shallow', pinned: false, carries: 0, ...extra,
} as Task)

const today = (commitments: Task[], domain: 'personal' | 'work' = 'personal') => renderToStaticMarkup(<TodayView domain={domain} currentDay="2026-12-09" place="home"
  onPlaceOverride={() => {}} onGone={() => {}} commitments={commitments} weeklyCommitments={[]}
  habits={[]} habitEntries={[]} onHabitPart={() => {}} plan={plan} energy="shallow" onMinutes={() => {}} onEnergy={() => {}} weekPaid={false} floorToday={false}
  strategicTodayMin={0} onFloorNight={() => {}} onStrategic={() => {}} untriaged={[]} guesses={{}} projects={[]} onConfirm={() => {}}
  openCount={0} openMin={0} onToggle={() => {}} onOpen={() => {}} doneTasks={[]} calendar={[]} mailAppUrl="" />)

for (const domain of ['personal', 'work'] as const) {
  it(`collapses overdue tasks into one retriage row, with starred ones on top, in ${domain}`, () => {
    const html = today([
      task('pay rent', { domain, dueDate: '2026-12-09' }),
      task('old bill', { domain, dueDate: '2026-12-01' }),
      task('old form', { domain, dueDate: '2026-12-03' }),
      task('starred late', { domain, dueDate: '2026-12-02', pinned: true }),
    ], domain)
    expect(html).toContain('retriage overdue tasks (2)')
    expect(html).not.toContain('old bill')
    expect(html).not.toContain('old form')
    const starred = html.indexOf('starred late')
    expect(starred).toBeGreaterThan(-1)
    expect(starred).toBeLessThan(html.indexOf('retriage overdue tasks'))
    expect(html.indexOf('retriage overdue tasks')).toBeLessThan(html.indexOf('pay rent'))
  })
}

it('has no retriage row once nothing is overdue', () => {
  const html = today([task('pay rent', { dueDate: '2026-12-09' })])
  expect(html).not.toContain('retriage')
})

it('does not celebrate an empty day while overdue tasks wait', () => {
  const html = today([task('old bill', { dueDate: '2026-12-01' })])
  expect(html).toContain('retriage overdue tasks (1)')
  expect(html).not.toContain('nothing due today')
})
