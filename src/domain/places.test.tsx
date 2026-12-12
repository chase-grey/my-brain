import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { defaultSettings, loadSettings, saveSettings } from '../settings'
import { syncedFields } from '../settingsSync'
import { commitmentHint } from '../views/TodayView'
import { keptSpots, TaskPage } from '../views/TaskPage'
import { PlacesCard, WherePicker } from '../views/Whereabouts'
import { task as fixture } from './fixtures'
import { buildNowPlan } from './personalNow'
import { isHere, keptPlaces, placeChoices, savedPlaces, spotFromWifi, spotNames, withoutPlace, withPlace, type SavedPlace } from './places'
import { routineReminders } from './remind'
import { routineHere } from './routine'
import type { Task } from './types'

// Issue #82: places of his own, each with its wifi, that tasks and repeating tasks can be given beside home, work and out.

const gym: SavedPlace = { id: 'p-gym', name: 'Gym', wifi: 'IronWorks, IronWorks 5G' }
const mom: SavedPlace = { id: 'p-mom', name: 'mom’s', wifi: 'Parker Home' }
const known = [gym, mom]

function routine(id: string, extra: Partial<Task> = {}): Task {
  return {
    id, taskId: id, domain: 'personal', title: 'supplement', completed: false, estimateMin: 2, originalEstimateMin: 2, priority: 3, energy: 'shallow',
    pinned: false, carries: 0, metadataComplete: true, recurrence: 'daily', repeatFrom: '2026-11-01', ...extra,
  }
}

describe('saved places', () => {
  it('are kept as JSON in settings, and anything unreadable is left out', () => {
    expect(savedPlaces(keptPlaces(known))).toEqual(known)
    expect(savedPlaces('')).toEqual([])
    expect(savedPlaces('not json')).toEqual([])
    expect(savedPlaces('[{"name":"x"},{"id":"a","name":3,"wifi":"net"}]')).toEqual([{ id: 'a', name: '', wifi: 'net' }])
    expect(keptPlaces([])).toBe('[]')
  })

  it('are added, changed in place and deleted', () => {
    expect(withPlace([gym], mom)).toEqual([gym, mom])
    expect(withPlace(known, { ...gym, name: 'gym' })).toEqual([{ ...gym, name: 'gym' }, mom])
    expect(withoutPlace(known, gym.id)).toEqual([mom])
  })

  it('are offered to a task only once they have a name', () => {
    expect(placeChoices([...known, { id: 'blank', name: '  ', wifi: 'x' }])).toEqual([{ value: 'p-gym', label: 'Gym' }, { value: 'p-mom', label: 'mom’s' }])
  })

  it('ride to every device in settings.json and stay on this one', () => {
    expect(syncedFields).toContain('places')
    expect(defaultSettings.places).toBe('')
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) })
    saveSettings({ ...defaultSettings, places: keptPlaces(known) }, 'personal')
    expect(savedPlaces(loadSettings('personal').places)).toEqual(known)
    vi.unstubAllGlobals()
  })
})

describe('where he is', () => {
  it('is the saved place whose wifi the phone is on, any of its networks, in any case', () => {
    expect(spotFromWifi({ wifi: true, name: 'ironworks 5g', allowed: true }, known)).toBe('p-gym')
    expect(spotFromWifi({ wifi: true, name: 'Parker Home', allowed: true }, known)).toBe('p-mom')
  })

  it('is no saved place off wifi, on another network, with no name to read, or in a browser', () => {
    expect(spotFromWifi({ wifi: false, allowed: true }, known)).toBeUndefined()
    expect(spotFromWifi({ wifi: true, name: 'Cafe', allowed: true }, known)).toBeUndefined()
    expect(spotFromWifi({ wifi: true, allowed: false }, known)).toBeUndefined()
    expect(spotFromWifi(undefined, known)).toBeUndefined()
    expect(spotFromWifi({ wifi: true, name: 'IronWorks', allowed: true }, [{ ...gym, name: '' }])).toBeUndefined()
  })
})

describe('a task with places of his own', () => {
  it('is here at any one of its places, a saved one or home', () => {
    const supplement = routine('s', { place: ['home'], spots: [mom.id] })
    expect(routineHere(supplement, 'home')).toBe(true)
    expect(routineHere(supplement, 'out', mom.id, known)).toBe(true)
    expect(routineHere(supplement, 'out', gym.id, known)).toBe(false)
    expect(routineHere(supplement, 'out')).toBe(false)
    expect(routineHere(supplement, 'office')).toBe(false)
  })

  it('with only saved places is not here anywhere else, and with no place at all is here anywhere', () => {
    expect(isHere({ spots: [gym.id] }, 'home', undefined, known)).toBe(false)
    expect(isHere({ spots: [gym.id] }, 'out', gym.id, known)).toBe(true)
    expect(isHere({}, 'out', gym.id, known)).toBe(true)
  })

  it('left with only a deleted place is anywhere again, never nowhere', () => {
    expect(isHere({ spots: ['gone'] }, 'home', undefined, known)).toBe(true)
    expect(isHere({ place: ['office'], spots: ['gone'] }, 'home', undefined, known)).toBe(false)
  })

  it('notifies only while he is at one of its places', () => {
    const supplement = routine('s', { place: ['home'], spots: [mom.id], notifyAt: '07:00' })
    const now = '2026-11-25T14:30'
    expect(routineReminders([supplement], now, 'out', 2, { spot: mom.id, known }).map((item) => item.taskId)).toEqual(['s'])
    expect(routineReminders([supplement], now, 'out', 2, { spot: gym.id, known })).toEqual([])
    expect(routineReminders([supplement], now, 'home', 2).map((item) => item.taskId)).toEqual(['s'])
  })

  it('is suggested for extra time only there', () => {
    const lift = fixture({ id: 'lift', taskId: 'lift', pinned: true, spots: [gym.id] })
    const input = { domain: 'personal' as const, today: '2026-08-28', availableMin: 60, weeklyCapacityMin: 300, energy: 'shallow' as const, place: 'out' as const, known }
    expect(buildNowPlan([lift], { ...input, spot: gym.id }).tasks.map((item) => item.id)).toEqual(['lift'])
    expect(buildNowPlan([lift], input).tasks).toEqual([])
  })

  it('says where it is done when it is not here', () => {
    const lift = routine('lift', { spots: [gym.id] })
    expect(commitmentHint(lift, '2026-11-25', 'home', { known })).toBe('when you’re at Gym')
    expect(commitmentHint(lift, '2026-11-25', 'out', { spot: gym.id, known })).toBeUndefined()
    expect(spotNames({ spots: [gym.id, 'gone'] }, known)).toEqual(['Gym'])
  })
})

describe('the task form', () => {
  const page = (existingTask?: Task) => renderToStaticMarkup(<TaskPage domain="personal" existingTask={existingTask} savedPlaces={known} projects={[]} onAdd={() => {}} onUpdate={() => {}} onDelete={() => {}} onDone={() => {}} onNotMine={() => {}} onCancel={() => {}} />)

  it('offers the saved places under where, beside home, work and out, picked when the task has them', () => {
    const html = page(routine('s', { place: ['home'], spots: [mom.id] }))
    expect(html).toMatch(/aria-pressed="true"[^>]*>at home</)
    expect(html).toMatch(/aria-pressed="true"[^>]*>mom’s</)
    expect(html).toMatch(/aria-pressed="false"[^>]*>Gym</)
    expect(html).toMatch(/aria-pressed="false"[^>]*>out</)
  })

  it('keeps only the saved places that are still there', () => {
    expect(keptSpots([gym.id, 'gone'], known)).toEqual([gym.id])
    expect(keptSpots(['gone'], known)).toBeUndefined()
    expect(keptSpots([], known)).toBeUndefined()
  })
})

describe('settings and today', () => {
  it('list each place with its name and wifi, and add another', () => {
    const html = renderToStaticMarkup(<PlacesCard settings={{ ...defaultSettings, places: keptPlaces(known) }} onSettings={() => {}} />)
    expect(html).toContain('<h2>places</h2>')
    expect(html).toContain('value="Gym"')
    expect(html).toContain('value="IronWorks, IronWorks 5G"')
    expect(html).toContain('>add place<')
    expect(html).toContain('>delete<')
  })

  it('names the saved place he is at on today', () => {
    const html = renderToStaticMarkup(<WherePicker place="out" spotName="Gym" asking={false} onPick={() => {}} onAsk={() => {}} onGone={() => {}} currentDay="2026-11-25" />)
    expect(html).toContain('Gym · auto')
  })
})
