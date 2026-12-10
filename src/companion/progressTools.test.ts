import { describe, expect, it, vi } from 'vitest'
import { describeAction } from './actions'
import { companionTools, executeTool, progressItems, type CompanionActions } from './companionTools'
import { emptyAreaFields, type AreaFields } from '../domain/areas'

const today = '2026-12-10'
const state: AreaFields = {
  ...emptyAreaFields,
  areaThings: [{ id: 't1', area: 'creativity', title: 'guitar' }, { id: 'project:p1', area: 'projects', title: 'basement', happy: 'happy' }],
  areaChallenges: [{ id: 'c1', area: 'connection', title: 'dinners out', target: 4, counts: 'logs', startOn: '2026-12-01', taps: 0 }],
}

describe('moving progress items in chat', () => {
  it('lists things and challenges with their slice, connection named by its three, and no project things', () => {
    expect(progressItems(state, today)).toEqual([
      { kind: 'thing', id: 't1', title: 'guitar', slice: 'creativity' },
      { kind: 'challenge', id: 'c1', title: 'dinners out', slice: 'friends' },
    ])
  })

  it('has a tool to move a challenge from friends to romantic, with undo', async () => {
    expect(companionTools({ hasVault: false }).map((tool) => tool.name)).toEqual(expect.arrayContaining(['list_progress', 'move_progress_item']))
    const undo = vi.fn()
    const actions = {
      listProgress: () => progressItems(state, today),
      moveProgressItem: vi.fn(() => ({ item: { kind: 'challenge', id: 'c1', title: 'dinners out', slice: 'romantic' }, from: 'friends', undo })),
    } as unknown as CompanionActions
    const outcome = await executeTool('move_progress_item', { kind: 'challenge', id: 'c1', slice: 'romantic' }, { actions })
    expect(outcome).toMatchObject({ ok: true })
    expect(actions.moveProgressItem).toHaveBeenCalledWith('challenge', 'c1', 'romantic')
    if (!outcome.ok || !outcome.undo) throw new Error('expected an undo')
    await outcome.undo()
    expect(undo).toHaveBeenCalled()
    expect(await describeAction('move_progress_item', { kind: 'challenge', id: 'c1', slice: 'romantic' }, { actions })).toEqual({
      weight: 'light', title: 'move "dinners out" to romantic', done: 'moved "dinners out" to romantic', fields: [{ label: 'from', value: 'friends' }],
    })
    expect(await describeAction('list_progress', {}, { actions })).toBeUndefined()
  })

  it('refuses a slice that is not one, a thing to projects, and a space without progress', async () => {
    const actions = { listProgress: () => [], moveProgressItem: vi.fn(() => undefined) } as unknown as CompanionActions
    expect(await executeTool('move_progress_item', { kind: 'challenge', id: 'c1', slice: 'connection' }, { actions })).toMatchObject({ ok: false, error: expect.stringContaining('slice must be one of') })
    expect(await executeTool('move_progress_item', { kind: 'thing', id: 't1', slice: 'projects' }, { actions })).toEqual({ ok: false, error: 'projects holds challenges only' })
    expect(await executeTool('move_progress_item', { kind: 'challenge', id: 'nope', slice: 'family' }, { actions })).toEqual({ ok: false, error: 'no challenge with that id' })
    expect(await executeTool('move_progress_item', { kind: 'challenge', id: 'c1', slice: 'family' }, { actions: {} as CompanionActions })).toEqual({ ok: false, error: 'progress is not kept in this space' })
  })
})
