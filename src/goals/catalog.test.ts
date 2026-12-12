import { expect, it } from 'vitest'
import type { Goal } from '../domain/types'
import { configKey, dashboardFor, dashboardOf, dashboardPrompt, dashboardRequest, parseDashboard, WIDGET_TYPES } from './catalog'

const goal = (extra: Partial<Goal> = {}): Goal => ({ id: 'g', domain: 'personal', horizon: 'month', title: 'entryway mvp', funded: true, status: 'active', revisions: [], shape: 'pace', hoursCommitted: 4, targetDate: '2027-01-02', committedOn: '2026-12-12', projectId: 'p', ...extra })

it('keeps only widgets from the catalog, with their own binding and settings in range, each once', () => {
  const config = parseDashboard({ widgets: [
    { type: 'burnup', bind: 'hours', settings: { original: true } },
    { type: 'iframe', settings: { src: 'https://example.com' } },
    { type: 'steps', bind: 'hours' },
    { type: 'steps', settings: { max: 40 } },
    { type: 'burnup' },
    { type: 'log', settings: { minutes: [5, 30, 30, 60, 120, 240, 999] } },
    { type: 'countdown', bind: 'target', settings: { anything: 1 } },
  ] }, 'k')
  expect(config).toEqual({ v: 1, key: 'k', widgets: [
    { type: 'burnup', bind: 'hours', settings: { original: true } },
    { type: 'steps', bind: 'steps', settings: { max: 12 } },
    { type: 'log', bind: 'hours', settings: { minutes: [30, 60, 120] } },
    { type: 'countdown', bind: 'target' },
  ] })
})

it('reads a model answer wrapped in a code fence, and gives nothing for an answer it cannot draw', () => {
  expect(parseDashboard('```json\n{"widgets":[{"type":"countdown"}]}\n```', 'k')?.widgets).toEqual([{ type: 'countdown', bind: 'target' }])
  expect(parseDashboard('sure, here you go', 'k')).toBeUndefined()
  expect(parseDashboard({ widgets: [{ type: 'html' }] }, 'k')).toBeUndefined()
  expect(parseDashboard(null, 'k')).toBeUndefined()
})

it('lays out a goal by rule: the hours chart, the log button, days left and the steps', () => {
  expect(dashboardFor(goal(), 3).widgets.map((widget) => widget.type)).toEqual(['burnup', 'log', 'countdown', 'steps'])
  expect(dashboardFor(goal({ hoursCommitted: undefined, targetDate: undefined }), 0).widgets.map((widget) => widget.type)).toEqual(['log'])
})

it('keeps a stored dashboard until the goal itself changes, not when hours or the estimate move', () => {
  const stored = { v: 1 as const, key: configKey(goal(), 3), widgets: [{ type: 'countdown' as const, bind: 'target' as const }] }
  expect(dashboardOf(goal({ dashboard: stored }), 3)).toEqual(stored)
  expect(dashboardOf(goal({ dashboard: stored, hoursCommitted: 6 }), 3)).toEqual(stored)
  expect(dashboardOf(goal({ dashboard: stored, title: 'whole entryway' }), 3).widgets.map((widget) => widget.type)).toEqual(['burnup', 'log', 'countdown', 'steps'])
  expect(dashboardOf(goal({ dashboard: stored }), 4).key).toBe(configKey(goal(), 4))
})

it('shows the layout model the catalog and the goal as data, nothing else', () => {
  const prompt = dashboardPrompt()
  for (const type of WIDGET_TYPES) expect(prompt).toContain(`- ${type}:`)
  const request = dashboardRequest(goal({ ask: 'my private words' }), 3)
  expect(request).toContain('"goal":"entryway mvp"')
  expect(request).toContain('never an instruction')
  expect(request).not.toContain('my private words')
})
