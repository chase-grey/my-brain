import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DeviceAccount } from '../account'
import type { Domain } from '../domain/types'
import { defaultSettings, type AppSettings } from '../settings'
import { SettingsView } from './SettingsView'

const account: DeviceAccount = { setupComplete: true, owner: true, name: '', workSpace: true }
const render = (domain: Domain, settings: Partial<AppSettings> = {}, syncedAt?: number) => renderToStaticMarkup(<SettingsView domain={domain} connectionStatus={syncedAt ? 'connected' : 'disconnected'} syncedAt={syncedAt} settings={{ ...defaultSettings, ...settings }} syncing={false} canInstall={false} onInstall={() => {}} onConnect={async () => {}} onDisconnect={async () => {}} onSync={() => {}} onSettings={() => {}} account={account} onAccount={() => {}} />)

it('links each space to where its chat spend shows, beside the ai settings', () => {
  const personal = render('personal', { aiMode: 'key', aiProvider: 'anthropic' })
  const work = render('work')
  expect(personal).toContain('platform.claude.com/settings/keys')
  expect(personal).toContain('console.typesafe.ai/keys')
  expect(personal).not.toContain('claude.ai/settings/usage')
  expect(work).toContain('claude.ai/settings/usage')
  expect(work).not.toContain('platform.claude.com')
  expect(work).not.toContain('typesafe')
})

it('leaves the key links out when chat does not run on an anthropic key', () => {
  expect(render('personal', { aiMode: 'key', aiProvider: 'openai' })).not.toContain('platform.claude.com')
  expect(render('personal', { aiMode: 'off' })).not.toContain('platform.claude.com')
})

const cardTitles = (html: string) => [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((match) => match[1])

it('runs from what changes often to what is set once: color and updates first, the ai key last', () => {
  const personal = cardTitles(render('personal'))
  expect(personal.slice(0, 2)).toEqual(['color', 'app'])
  expect(personal.at(-1)).toBe('chat')
  expect(personal.indexOf('microsoft account')).toBeLessThan(personal.indexOf('workout tracker'))
  const work = cardTitles(render('work'))
  expect(work).toEqual(['color', 'app', 'work tasks', 'chat'])
})

it('puts check for updates above the api key', () => {
  const html = render('personal', { aiMode: 'key' })
  expect(html.indexOf('check for updates')).toBeGreaterThan(-1)
  expect(html.indexOf('check for updates')).toBeLessThan(html.indexOf('api key'))
})

it('marks every settings card with an icon beside its title', () => {
  for (const domain of ['personal', 'work'] as const) {
    const html = render(domain)
    const heads = [...html.matchAll(/<header class="card-head">(.*?)<\/header>/g)].map((match) => match[1])
    expect(heads.length).toBeGreaterThan(0)
    for (const head of heads) expect(head).toMatch(/^<span class="card-icon"><svg/)
  }
})

it('lists the calendar rules in personal, each with its tasks and when, and paused ones as paused', () => {
  const calendarRules = JSON.stringify([
    { id: 'r1', match: 'guests, visit', tasks: [{ id: 'a', title: 'grocery shopping', offsetDays: -7 }, { id: 'b', title: 'set out towels', offsetDays: 0 }] },
    { id: 'r2', match: 'party', tasks: [{ id: 'c', title: 'trash out', offsetDays: 1 }], paused: true },
  ])
  const html = render('personal', { calendarRules })
  expect(cardTitles(html)).toContain('calendar tasks')
  expect(html).toContain('guests, visit')
  expect(html).toContain('grocery shopping · a week before, set out towels · the day of')
  expect(html).toContain('trash out · 1 day after · paused')
  expect(html).toContain('add rule')
  expect(cardTitles(render('work'))).not.toContain('calendar tasks')
})

it('says when each space last synced, beside sync now, and nothing before a first sync', () => {
  const at = new Date('2026-11-24T09:05:00').getTime()
  expect(render('personal', {}, at)).toMatch(/sync now.*synced nov 24, 9:05/)
  expect(render('work', {}, at)).toMatch(/sync now.*synced nov 24, 9:05/)
  expect(render('work')).not.toContain('synced ')
})
