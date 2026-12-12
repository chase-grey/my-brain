import { describe, expect, it, vi } from 'vitest'
import { WorkBridgeProvider } from './workBridgeProvider'

describe('work bridge provider', () => {
  it('maps the bridge tasks', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ entryId: 'id', subject: 'ship', complete: false, dueDate: null, importance: 2, notes: 'before friday' }]), { status: 200 }))
    await expect(new WorkBridgeProvider(undefined, fetcher).listTasks()).resolves.toEqual([{
      id: 'id', providerListId: 'work', domain: 'work', title: 'ship', dueDate: undefined, completed: false, completedOn: undefined, important: true, notes: 'before friday',
    }])
    expect(fetcher).toHaveBeenCalledWith('http://127.0.0.1:47321/tasks', expect.anything())
  })

  it('takes a whole sort from the bridge, leaving any energy behind, and drops a broken one', async () => {
    const tasks = [
      { entryId: 'a', subject: 'sorted', complete: false, sort: { estimateMin: 90, priority: 2, energy: 'deep', hiddenUntil: '2026-12-24', pinned: true, extra: 'no' } },
      { entryId: 'b', subject: 'half', complete: false, sort: { estimateMin: 90, priority: 9 } },
      { entryId: 'c', subject: 'odd', complete: false, sort: { estimateMin: 20, priority: 4, energy: 'loud', hiddenUntil: 'soon' } },
    ]
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(tasks), { status: 200 }))
    const [a, b, c] = await new WorkBridgeProvider(undefined, fetcher).listTasks()
    expect(a.sorted).toEqual({ estimateMin: 90, priority: 2, hiddenUntil: '2026-12-24', pinned: true })
    expect(b.sorted).toBeUndefined()
    expect(c.sorted).toEqual({ estimateMin: 20, priority: 4, hiddenUntil: undefined, pinned: false })
    expect(a.sorted).not.toHaveProperty('energy')
  })

  it('reads work events for a span of days', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ events: [{ id: 'a', subject: 'standup', start: '2026-11-02T09:00:00', end: '2026-11-02T09:30:00', isAllDay: false, free: false }, { id: 'b', subject: 'hold', start: '2026-11-02T13:00:00', end: '2026-11-02T14:00:00', isAllDay: false, free: true }] }), { status: 200 }))
    await expect(new WorkBridgeProvider(undefined, fetcher).events('2026-11-02', '2026-11-09')).resolves.toEqual([
      { id: 'a', subject: 'standup', start: '2026-11-02T09:00:00', end: '2026-11-02T09:30:00', isAllDay: false, free: false },
      { id: 'b', subject: 'hold', start: '2026-11-02T13:00:00', end: '2026-11-02T14:00:00', isAllDay: false, free: true },
    ])
    expect(fetcher).toHaveBeenCalledWith('http://127.0.0.1:47321/calendar?start=2026-11-02&end=2026-11-09', expect.anything())
  })
})
