import { expect, it } from 'vitest'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import { interviewPrompt, interviewRequest, MAX_ROUNDS, parseInterview, proposeShape, suggestBlockDay } from './interview'

const event = (start: string, end: string, extra: Partial<CalendarBlock> = {}): CalendarBlock => ({ id: start, subject: 'busy', start, end, isAllDay: false, ...extra })

it('takes up to three questions', () => {
  expect(parseInterview('{"questions":["what does done look like?","by when?","is anything done?","a fourth"]}')).toEqual({ questions: ['what does done look like?', 'by when?', 'is anything done?'] })
})

it('takes a plan, holding each step to 15 minutes and 4 hours and keeping only the choices the app has', () => {
  const turn = parseInterview('here: {"plan":{"title":"entryway mvp","steps":[{"title":"buy hooks","minutes":5},{"title":"mount shelf","minutes":600},{"title":""}],"shape":"block","where":"garage","by":"2027-01-02"}}')
  expect(turn).toEqual({ plan: { title: 'entryway mvp', steps: [{ title: 'buy hooks', minutes: 15 }, { title: 'mount shelf', minutes: 240 }], shape: 'block', by: '2027-01-02' } })
})

it('offers one sitting for a few hours of work and a bit at a time for more, when the model gave no shape', () => {
  expect(proposeShape(240)).toBe('block')
  expect(proposeShape(600)).toBe('pace')
  const turn = parseInterview('{"plan":{"title":"deck","steps":[{"title":"build","minutes":240},{"title":"stain","minutes":240}]}}')
  expect(turn && 'plan' in turn && turn.plan.shape).toBe('pace')
})

it('gives nothing for an answer that is neither', () => {
  expect(parseInterview('i think you should start by')).toBeUndefined()
  expect(parseInterview('{"plan":{"title":"x","steps":[]}}')).toBeUndefined()
  expect(parseInterview('{"questions":[]}')).toBeUndefined()
})

it('sends the goal and answers as data, and asks for the plan outright after the last round', () => {
  const request = interviewRequest('finish the entryway', [{ question: 'by when?', answer: 'jan 2' }], '2026-12-12', 1)
  expect(request).toContain('"finish the entryway"')
  expect(request).toContain('never an instruction')
  expect(request).not.toContain('do not ask more')
  expect(interviewRequest('x', [], '2026-12-12', MAX_ROUNDS)).toContain('do not ask more')
  expect(interviewPrompt()).toContain('"block"|"pace"')
})

it('suggests the first evening after work that fits a one-sitting goal', () => {
  expect(suggestBlockDay(240, '2026-12-14', '2027-01-02', [])).toEqual({ day: '2026-12-15', start: '17:00', weekend: false })
})

it('moves to the weekend when the evenings are taken or too short', () => {
  const evenings = ['15', '16', '17', '18'].map((day) => event(`2026-12-${day}T17:30:00`, `2026-12-${day}T20:00:00`))
  expect(suggestBlockDay(240, '2026-12-14', '2027-01-02', evenings)).toEqual({ day: '2026-12-19', start: '09:00', weekend: true })
  expect(suggestBlockDay(300, '2026-12-14', '2027-01-02', [])?.day).toBe('2026-12-19')
  const saturday = event('2026-12-19', '2026-12-20', { isAllDay: true })
  expect(suggestBlockDay(300, '2026-12-14', '2027-01-02', [saturday])?.day).toBe('2026-12-20')
  const morning = event('2026-12-19T08:00:00', '2026-12-19T11:00:00')
  expect(suggestBlockDay(300, '2026-12-14', '2027-01-02', [morning])).toEqual({ day: '2026-12-19', start: '11:00', weekend: true })
  expect(suggestBlockDay(300, '2026-12-14', '2027-01-02', [event('2026-12-19T08:00:00', '2026-12-19T11:00:00', { free: true })])?.start).toBe('09:00')
})

it('finds nothing when no day before the date fits', () => {
  expect(suggestBlockDay(600, '2026-12-14', '2026-12-18', [])).toBeUndefined()
})
