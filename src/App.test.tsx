import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Workspace, mailIdFromHash, mailTaskIdFromHash } from './App'
import type { DeviceAccount } from './account'

const owner: DeviceAccount = { setupComplete: true, owner: true, name: '', workSpace: true }

afterEach(() => vi.unstubAllGlobals())
it('renders each space using only its own stored tasks', () => {
  // Starred, so the overdue task keeps its own row on today instead of waiting behind the retriage row.
  const task = { id: 'same', taskId: 'same', completed: false, dueDate: '2000-01-01', estimateMin: 30, originalEstimateMin: 30, priority: 2, energy: 'shallow', pinned: true, carries: 0 }
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'my-brain.tasks.v1' ? JSON.stringify([{ ...task, domain: 'personal', title: 'Private dentist appointment' }, { ...task, domain: 'work', title: 'Work release review' }]) : null })
  const work = renderToStaticMarkup(<Workspace activeDomain="work" onDomain={() => {}} account={owner} onAccount={() => {}} />)
  const personal = renderToStaticMarkup(<Workspace activeDomain="personal" onDomain={() => {}} account={owner} onAccount={() => {}} />)
  expect(work).toContain('Work release review')
  expect(work).not.toContain('Private dentist appointment')
  expect(work).not.toContain('personal care')
  expect(personal).toContain('Private dentist appointment')
  expect(personal).not.toContain('Work release review')
  expect(work).toContain('>chat<')
  expect(personal).toContain('>chat<')
  // Today has no bar to type a task into, in either space: the new button adds one.
  for (const today of [work, personal]) {
    expect(today).not.toContain('add a task')
    expect(today).not.toContain('quick-add')
  }
  expect(work).not.toContain('>stores<')
  expect(personal).toContain('>stores<')
  expect(work).not.toContain('>usage<')
  expect(personal).not.toContain('>usage<')
})

it('reads the message the mail app handed over from the hash', () => {
  expect(mailIdFromHash(`#chat/mail/${encodeURIComponent('AQMk/ab+c=')}`)).toBe('AQMk/ab+c=')
  expect(mailIdFromHash('#chat/mail/')).toBeUndefined()
  expect(mailIdFromHash('#chat/talk')).toBeUndefined()
  expect(mailIdFromHash('#chat/mail/%E0%A4%A')).toBeUndefined()
})

it('puts the dot on … and on settings for a waiting update and nothing else', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8')
  expect(source).toMatch(/const settingsDot = updateReady\r?\n/)
  const dots = source.split('\n').filter((line) => line.includes('nav-dot'))
  expect(dots.length).toBeGreaterThan(0)
  for (const line of dots) expect(line).toContain('settingsDot &&')
})

it('reads the message the mail app handed over to make a task of', () => {
  expect(mailTaskIdFromHash(`#task/mail/${encodeURIComponent('AQMk/ab+c=')}`)).toBe('AQMk/ab+c=')
  expect(mailTaskIdFromHash('#task/mail/')).toBeUndefined()
  expect(mailTaskIdFromHash('#task/abc')).toBeUndefined()
  expect(mailTaskIdFromHash('#chat/mail/abc')).toBeUndefined()
  expect(mailTaskIdFromHash('#task/mail/%E0%A4%A')).toBeUndefined()
})
