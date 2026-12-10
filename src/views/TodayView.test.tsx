import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { inboxLine, showsCalendar, TodayView } from './TodayView'

describe('the calendar on today', () => {
  const event = { id: 'e1', subject: 'standup', start: '2026-12-10T09:00:00', end: '2026-12-10T09:30:00', isAllDay: false, showAs: 'busy' }
  const today = (domain: 'personal' | 'work') => renderToStaticMarkup(<TodayView domain={domain} currentDay="2026-12-10" place="office" onPlaceOverride={() => {}} onGone={() => {}}
    commitments={[]} weeklyCommitments={[]} plan={{ suggested: [], fitMin: 0 } as never} energy="shallow" onMinutes={() => {}} onEnergy={() => {}}
    weekPaid floorToday strategicTodayMin={0} onFloorNight={() => {}} onStrategic={() => {}} untriaged={[]} guesses={{}} projects={[]} onConfirm={() => {}}
    openCount={0} openMin={0} onToggle={() => {}} onOpen={() => {}} doneTasks={[]} calendar={[event as never]} mailAppUrl="" />)

  it('lists the day in personal and is not drawn in work', () => {
    expect(showsCalendar('personal')).toBe(true)
    expect(showsCalendar('work')).toBe(false)
    expect(today('personal')).toContain('standup')
    expect(today('work')).not.toContain('standup')
  })
})

describe('email on today', () => {
  it('has nothing to show until mail needs something done', () => {
    expect(inboxLine(undefined)).toBeUndefined()
    expect(inboxLine({ needsMe: 0 })).toBeUndefined()
  })

  it('says how many need me', () => {
    expect(inboxLine({ needsMe: 1 })).toBe('1 needs me')
    expect(inboxLine({ needsMe: 4 })).toBe('4 need me')
  })
})
