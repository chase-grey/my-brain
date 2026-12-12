import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { doneToday } from '../domain/doneToday'
import type { Activity, Task } from '../domain/types'
import { DoneTodayCard } from './TodayView'

const today = '2026-11-25'
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, taskId: id, domain: 'personal', title: id, completed: true, estimateMin: 5, originalEstimateMin: 5, priority: 3, energy: 'shallow', pinned: false, carries: 0, ...extra })
const ticked = (taskId: string, time: string): Activity => ({ id: `${taskId}-${time}`, domain: 'personal', kind: 'task-completed', taskId, occurredAt: new Date(`${today}T${time}:00`).toISOString() })

describe('done today card, issue #34', () => {
  const tasks = [task('milk', { storeType: 'grocery' }), task('eggs', { storeType: 'grocery' }), task('call mom', { estimateMin: 30 })]
  const rows = doneToday(tasks, [ticked('milk', '09:00'), ticked('eggs', '10:00'), ticked('call mom', '11:00')], today, 'personal')

  it('counts a store’s things bought as one task, named for the store, with the things under it', () => {
    const html = renderToStaticMarkup(createElement(DoneTodayCard, { tasks: rows, onToggle: () => {}, onOpen: () => {} }))
    expect(html).toMatch(/class="count is-loud">2</)
    expect(html).toContain('aria-label="undo grocery shopping"')
    expect(html).toContain('eggs · milk')
    expect(html).not.toContain('aria-label="undo milk"')
    expect(html.indexOf('undo call mom')).toBeLessThan(html.indexOf('undo grocery shopping'))
  })

  it('takes every thing in the row back with its check', () => {
    const taken: string[] = []
    const group = rows.find((row) => row.items)!
    const element = DoneTodayCard({ tasks: [group], onToggle: (id) => taken.push(id), onOpen: () => {} })!
    const list = (element.props as { children: { props: { children: { props: { onToggle: () => void } }[] } } }).children
    list.props.children[0].props.onToggle()
    expect(taken.sort()).toEqual(['eggs', 'milk'])
  })
})
