import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { WorkSession } from '../companion/workSessions'
import { SessionsList } from './SessionsView'

const session = (id: string, extra: Partial<WorkSession> = {}): WorkSession => ({ id, name: id, folder: 'lab', state: 'done', at: '2026-12-11T15:00:00.000Z', asked: '', said: '', headline: '', ...extra })
const now = new Date('2026-12-11T18:00:00.000Z')

it('draws a card for each state that has sessions, the ones waiting on him first and loud', () => {
  const page = renderToStaticMarkup(<SessionsList now={now} list={{ at: now.toISOString(), sessions: [session('lab 1'), session('lab 2', { state: 'asking' }), session('lab 3', { state: 'working' })] }} />)
  expect(page.indexOf('<h2>needs you</h2>')).toBeGreaterThan(-1)
  expect(page.indexOf('<h2>needs you</h2>')).toBeLessThan(page.indexOf('<h2>working</h2>'))
  expect(page.indexOf('<h2>working</h2>')).toBeLessThan(page.indexOf('<h2>done</h2>'))
  expect(page).toContain('<h2>needs you</h2><span class="count is-loud">1</span>')
  expect(page).not.toContain('<h2>idle</h2>')
})

it('says under a session what it reported, or what was asked of it when it reported nothing', () => {
  const page = renderToStaticMarkup(<SessionsList now={now} list={{ at: now.toISOString(), sessions: [session('lab 1', { asked: 'fix the build', headline: 'two tests still fail' }), session('lab 2', { asked: 'rename the flag' })] }} />)
  expect(page).toContain('<small>two tests still fail</small>')
  expect(page).not.toContain('fix the build')
  expect(page).toContain('<small>rename the flag</small>')
})

it('has nothing that types into a session, starts one or ends one', () => {
  const page = renderToStaticMarkup(<SessionsList now={now} list={{ at: now.toISOString(), sessions: [session('lab 1', { state: 'asking' })] }} />)
  expect(page).not.toMatch(/<input|<textarea|approve|reply|stop|send/)
})

it('says so in plain words while the pc is asked, when it does not answer, and when nothing is open', () => {
  expect(renderToStaticMarkup(<SessionsList waiting />)).toContain('waiting for the work pc')
  const quiet = renderToStaticMarkup(<SessionsList problem="the work pc is not answering" onAgain={() => {}} list={{ at: now.toISOString(), sessions: [session('lab 1')] }} />)
  expect(quiet).toContain('the work pc is not answering')
  expect(quiet).toContain('ask again')
  expect(quiet).toContain('lab 1')
  expect(renderToStaticMarkup(<SessionsList list={{ at: now.toISOString(), sessions: [] }} />)).toContain('no sessions')
})
