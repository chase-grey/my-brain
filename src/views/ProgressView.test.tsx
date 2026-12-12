import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { emptyProductState } from '../productState'
import { DoneSheet, ProgressView } from './ProgressView'
import type { Task } from '../domain/types'
import { wheelHue } from '../domain/sliceColor'
import { SliceColorSheet } from './SliceColor'
import { setSliceColor } from './sliceHue'

const product = { ...emptyProductState, ringCommitments: [{ domain: 'body' as const, commitment28: 8 }], ringEvidence: [{ domain: 'body' as const, on: '2026-11-01', value: 6 }] }
const render = (domain: 'personal' | 'work') => renderToStaticMarkup(<ProgressView domain={domain} product={product} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)

afterEach(() => vi.unstubAllGlobals())

it('shows the wheel above the week and goals on personal, and bars only on work', () => {
  vi.stubGlobal('location', { hash: '#progress' })
  const personal = render('personal')
  expect(personal).toContain('life wheel')
  expect(personal).toContain('this week')
  expect(personal).toContain('goals')
  expect(render('work')).not.toContain('life wheel')
})

it('drops a switched-off area from the wheel and will not open it', () => {
  vi.stubGlobal('location', { hash: '#progress/projects' })
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={{ ...product, ringOff: ['projects'] }} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  // Seven areas, with connection one slice until it is opened.
  expect(html.match(/class="slice-hit"/g)).toHaveLength(7)
  expect(html).not.toContain('projects')
  expect(html).toContain('this week')
})

it('opens the slice named in the hash with the wheel shrunk into the header', () => {
  vi.stubGlobal('location', { hash: '#progress/body' })
  const html = render('personal')
  expect(html).toContain('back to the wheel')
  expect(html).toContain('is-compact')
  expect(html).toContain('<h1 class="slice-title">body</h1>')
  expect(html).toContain('75%')
  expect(html).not.toContain('this week')
})

it('reads the body slice from workout-tracker when it has left a summary', () => {
  vi.stubGlobal('location', { hash: '#progress/body' })
  const weeks = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'].map((week) => ({ week, result: 'hit' as const }))
  const bodyTracker = { v: 1 as const, asOf: '2026-11-03', streak: 11, freezes: 4, weeksTracked: 16, weeks, goals: { open: 3, onPace: 3, met: 1, list: [{ title: 'bench 200 lbs', state: 'met' as const }] } }
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={{ ...emptyProductState, bodyTracker }} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  expect(html).toContain('aria-label="body · 100%"')
  expect(html).toContain('<span>streak</span><small>11 weeks</small>')
  expect(html).toContain('<span>weeks missed</span><small>0 of 4</small>')
  expect(html).toContain('<span>goals behind</span><small>0 of 4</small>')
  expect(html).toContain('href="/workout-tracker/?tab=progress"')
  expect(html).not.toContain('of target')
})

it('opens a slice judged by answers on its things, with no 28-day target', () => {
  vi.stubGlobal('location', { hash: '#progress/creativity' })
  const state = {
    ...emptyProductState,
    ringCommitments: [{ domain: 'creativity' as const, commitment28: 4 }],
    areaThings: [{ id: 'guitar', area: 'creativity' as const, title: 'guitar', happy: 'happy' as const, happyOn: '2026-11-01', streak: 12, streakOn: '2026-11-01' }],
    areaChallenges: [{ id: 'c', area: 'creativity' as const, title: 'songs learned', target: 5, counts: 'logs' as const, startOn: '2026-10-01', taps: 2 }],
  }
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={state} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  expect(html).toContain('>1 of 1 happy</span>')
  expect(html).toContain('could be more')
  expect(html).toContain('streak 12')
  expect(html).toContain('2 of 5')
  expect(html).toContain('aria-label="creativity · 70%"')
  expect(html).not.toContain('of target')
})

it('dims a slice whose answer is more than 35 days old and says the check-in is due', () => {
  vi.stubGlobal('location', { hash: '#progress/purpose' })
  const state = { ...emptyProductState, areaThings: [{ id: 'm', area: 'purpose' as const, title: 'mentoring', happy: 'happy' as const, happyOn: '2026-09-01' }] }
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={state} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  expect(html).toContain('is-stale')
  expect(html).toContain('purpose · 100% · check-in due')
  expect(html).toContain('>due</span>')
})

it('opens every slice on the same rating card: the percent, its bar and the slider', () => {
  const state = { ...product, moneyGoals: [{ id: 'g', title: 'saved', kind: 'reach' as const, figure: 'savings' as const, amount: 100, startOn: '2026-10-01', startValue: 0 }], moneySnapshots: [{ on: '2026-11-01', figures: { savings: 50 } }] as never, areaThings: [{ id: 'm', area: 'purpose' as const, title: 'mentoring', happy: 'happy' as const, happyOn: '2026-11-01' }] }
  for (const slice of ['purpose', 'romantic', 'friends', 'family', 'body', 'mind', 'creativity', 'projects', 'money', 'rest']) {
    vi.stubGlobal('location', { hash: `#progress/${slice}` })
    const html = renderToStaticMarkup(<ProgressView domain="personal" product={state} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
    expect(html.match(/class="card slice-detail slice-head"/g), slice).toHaveLength(1)
    expect(html, slice).toContain(`aria-label="my rating · ${slice}"`)
    // The percent is said once, on that card, and no card under it draws a bar for the slice again.
    expect(html.match(/class="slice-stat"/g)?.length ?? 0, slice).toBeLessThanOrEqual(1)
    expect(html.match(/class="slice-bar"/g), slice).toHaveLength(1)
  }
})

it('shows the percent he gave a slice in place of what was measured, with a way back', () => {
  vi.stubGlobal('location', { hash: '#progress/body' })
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={{ ...product, sliceRatings: [{ domain: 'body', percent: 40, on: '2026-11-03' }] }} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  expect(html).toContain('aria-label="body · 40%"')
  expect(html).toContain('<strong>40%</strong>')
  expect(html).toContain('mine · nov 3')
  expect(html).toContain('<span>measured</span><small>75%</small>')
  expect(html).toContain('clear my rating')
})

it('shows connection as one slice of the three averaged until it is tapped, then its three', () => {
  const state = { ...emptyProductState, areaThings: [
    { id: 'd', area: 'connection' as const, part: 'romantic' as const, title: 'date night', happy: 'not' as const, happyOn: '2026-11-01' },
    { id: 'c', area: 'connection' as const, part: 'family' as const, title: 'call home', happy: 'happy' as const, happyOn: '2026-11-01' },
  ] }
  const at = (hash: string) => { vi.stubGlobal('location', { hash }); return renderToStaticMarkup(<ProgressView domain="personal" product={state} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />) }
  const wheel = at('#progress')
  // Romantic reads 0% and family 100%; friends has nothing and is left out of the average.
  expect(wheel).toContain('aria-label="connection · 50%"')
  expect(wheel).not.toContain('>romantic<')
  const connection = at('#progress/connection')
  expect(connection).toContain('<h1 class="slice-title">connection</h1>')
  expect(connection).toContain('back to the wheel')
  expect(connection).toContain('aria-label="romantic · 0%"')
  expect(connection).toContain('aria-label="family · 100%"')
  expect(connection).not.toContain('aria-label="connection')
  expect(connection).not.toContain('this week')
  // Under the wheel, kept at full size, each of the three is named with its percent and opens from there.
  expect(connection).toContain('is-split')
  expect(connection).not.toContain('is-compact')
  expect(connection.match(/<span class="row-title">(romantic|friends|family)<\/span><small>[^<]*<\/small>/g)).toEqual([
    '<span class="row-title">romantic</span><small>0%</small>', '<span class="row-title">friends</span><small></small>', '<span class="row-title">family</span><small>100%</small>',
  ])
})

it('shows on this week how many tasks were done since monday, by group, each opening its list', () => {
  vi.stubGlobal('location', { hash: '#progress' })
  const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, domain: 'personal', title: id, completed: true, taskId: id, estimateMin: 30, originalEstimateMin: 30, priority: 3, energy: 'shallow', pinned: false, carries: 0, ...extra })
  const tasks = [task('long run', { projectId: 'run' }), task('stretch', { projectId: 'run' }), task('milk', { storeType: 'grocery' })]
  const state = {
    ...product,
    projects: [{ id: 'run', domain: 'personal' as const, title: 'run', status: 'active' as const, rhythm: 'pace' as const, drive: 'intrinsic' as const, mode: 'personal', servesDomain: 'body' as const }],
    activities: tasks.map((item) => ({ id: item.id, domain: 'personal' as const, kind: 'task-completed' as const, taskId: item.id, occurredAt: new Date('2026-11-03T15:00:00').toISOString() })),
  }
  const html = renderToStaticMarkup(<ProgressView domain="personal" product={state} tasks={tasks} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)
  expect(html).toContain('<li class="week-head"><span>done</span><small>3</small></li>')
  expect(html).toContain('<button class="slice-fact-button" type="button"><span>body</span><small>2</small></button>')
  expect(html).toContain('<button class="slice-fact-button" type="button"><span>to buy</span><small>1</small></button>')
  expect(renderToStaticMarkup(<ProgressView domain="work" product={emptyProductState} tasks={[]} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />)).toContain('<span>done</span><small>0</small>')

  const sheet = renderToStaticMarkup(<DoneSheet group={{ label: 'body', items: [{ id: 'a', title: 'long run', at: new Date('2026-11-03T15:00:00').toISOString() }, { id: 'b', title: 'vitamins', at: '2026-11-02' }] }} onClose={() => {}} />)
  expect(sheet).toContain('aria-label="body"')
  expect(sheet).toContain('<span class="row-title">long run</span>')
  expect(sheet).toContain('<span class="row-title">vitamins</span>')
})

it('shows how each slice has moved since the week began', () => {
  vi.stubGlobal('location', { hash: '#progress' })
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ weekStart: '2026-11-02', start: { body: 50 }, last: { body: 50 } }), setItem: () => {} })
  const html = render('personal')
  expect(html).toContain('<span>since monday</span>')
  expect(html).toContain('<span>body</span><small>50% → 75% · +25</small>')
  expect(render('work')).not.toContain('since monday')
})

it('opens connection a slice at a time, each with its own things, and never as a whole', () => {
  const state = { ...emptyProductState, areaThings: [
    { id: 'd', area: 'connection' as const, part: 'romantic' as const, title: 'date night', happy: 'not' as const, happyOn: '2026-11-01' },
    { id: 'c', area: 'connection' as const, part: 'family' as const, title: 'call home', happy: 'happy' as const, happyOn: '2026-11-01' },
  ] }
  const at = (hash: string) => { vi.stubGlobal('location', { hash }); return renderToStaticMarkup(<ProgressView domain="personal" product={state} currentDay="2026-11-04" heldEvents={{}} onProduct={() => {}} onGoals={() => {}} />) }
  const family = at('#progress/family')
  expect(family).toContain('<h1 class="slice-title">family</h1>')
  expect(family).toContain('call home')
  expect(family).not.toContain('date night')
  expect(family).toContain('aria-label="family · 100%"')
  expect(family).toContain('aria-label="romantic · 0%"')
  expect(family).toContain('aria-label="friends · dormant"')
  expect(family).not.toContain('aria-label="my rating · connection"')
})

it('offers a change of color in an open slice\'s menu, and wears the pick on the wheel and the slice, kept on the device', () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value) } })
  vi.stubGlobal('location', { hash: '#progress' })
  expect(render('personal')).not.toContain('change color')

  vi.stubGlobal('location', { hash: '#progress/body' })
  const before = render('personal')
  expect(before).toContain('>change color</button>')
  expect(before).toContain(wheelHue.body)

  setSliceColor('body', wheelHue.mind)
  try {
    const after = render('personal')
    // The body slice on the wheel, the header and the rating card all wear the pick; its own hue is gone.
    expect(after).not.toContain(wheelHue.body)
    expect(after).toContain(`--hue:${wheelHue.mind}`)
    expect(JSON.parse(kept.get('my-brain.sliceColors.v1')!)).toEqual({ body: wheelHue.mind })

    const sheet = renderToStaticMarkup(<SliceColorSheet slice="body" onClose={() => {}} />)
    expect(sheet.match(/<button class="swatch"/g)).toHaveLength(8)
    expect(sheet).toContain('aria-label="blue" aria-pressed="true"')
    expect(sheet).toContain('aria-label="red" aria-pressed="false"')
  } finally {
    setSliceColor('body', wheelHue.body)
  }
  expect(render('personal')).toContain(wheelHue.body)
})
