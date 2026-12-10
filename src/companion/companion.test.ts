import { describe, expect, it, vi } from 'vitest'
import { AnthropicClient, AnthropicError, type ContentBlock, type MessagesResponse } from './anthropicClient'
import { BridgeCompanionClient } from './bridgeCompanion'
import { createAnthropicCompanion, createBridgeCompanion, maxModelCalls } from './companion'
import type { CompanionActions } from './companionTools'
import { fakeActions } from './companionTools.test'
import { buildSystemPrompt, buildWorkPrompt, timeNowLine } from './companionPrompt'
import { clearHistory, conversationTitle, deleteConversation, historyStorageKey, loadHistory, resendWithinMs, resendable, resendsItself, saveConversation, type CompanionTurn } from './companionStore'

const reply = (content: MessagesResponse['content'], stop_reason = 'end_turn'): MessagesResponse => ({ id: 'm', content, stop_reason })
const actions = { createTask: vi.fn(() => ({ id: 'n1', title: 'call plumber', completed: false, estimateMin: 30, priority: 3 })) } as unknown as CompanionActions

function companionWith(responses: MessagesResponse[], history = [] as Parameters<typeof createAnthropicCompanion>[0]['history'] extends () => infer T ? T : never) {
  const client = { createMessage: vi.fn() } as unknown as AnthropicClient
  for (const response of responses) vi.mocked(client.createMessage).mockResolvedValueOnce(response)
  const companion = createAnthropicCompanion({ client, model: 'claude-sonnet-5-5', history: () => history, systemPrompt: () => 'sys', actions: () => actions })
  return { client, companion }
}

describe('anthropic companion', () => {
  const thought = { type: 'thinking', thinking: '', signature: 'sig' } as unknown as ContentBlock
  const sentTypes = (client: AnthropicClient, call: number) => vi.mocked(client.createMessage).mock.calls[call][0].messages.flatMap((message) => typeof message.content === 'string' ? [] : message.content.map((block) => block.type as string))

  it('hands off without the weaker model\'s reasoning, which the api refuses once the tools have changed', async () => {
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce(reply([thought, { type: 'tool_use', id: 'h1', name: 'hand_off', input: {} }], 'tool_use'))
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'here' }]))
    const result = await createAnthropicCompanion({ client, model: 'auto', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('plan my week')
    expect(result.text).toBe('here')
    const calls = vi.mocked(client.createMessage).mock.calls.map((call) => call[0])
    expect(calls.map((call) => call.model)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5'])
    // The tool list differs between the first request and the second, so nothing written against the first may go back.
    expect(calls[0].tools?.map((tool) => tool.name)).toContain('hand_off')
    expect(calls[1].tools?.map((tool) => tool.name)).not.toContain('hand_off')
    expect(sentTypes(client, 1)).toEqual(['tool_use', 'tool_result'])
  })

  it('keeps a model\'s reasoning between its own tool calls', async () => {
    const { client, companion } = companionWith([
      reply([thought, { type: 'tool_use', id: 'tu1', name: 'create_task', input: { title: 'call plumber' } }], 'tool_use'),
      reply([{ type: 'text', text: 'done' }]),
    ])
    await companion.send('add a task to call the plumber')
    expect(sentTypes(client, 1)).toEqual(['thinking', 'tool_use', 'tool_result'])
  })

  it('asks once more without the reasoning when a request that carried it is refused', async () => {
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce(reply([thought, { type: 'tool_use', id: 'tu1', name: 'create_task', input: { title: 'call plumber' } }], 'tool_use'))
      .mockRejectedValueOnce(new AnthropicError(400, '{"type":"error","error":{"type":"invalid_request_error","message":"messages.1.content.0: Invalid `signature` in `thinking` block."}}'))
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'done' }]))
    const result = await createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('add it')
    expect(result.text).toBe('done')
    expect(sentTypes(client, 2)).toEqual(['tool_use', 'tool_result'])
  })

  it('says why a request was refused, and does not ask again when there was no reasoning to drop', async () => {
    const client = { createMessage: vi.fn().mockRejectedValue(new AnthropicError(400, '{"type":"error","error":{"type":"invalid_request_error","message":"max_tokens: too large"}}')) } as unknown as AnthropicClient
    const failed = await createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('hey').catch((error: unknown) => error)
    expect(failed).toMatchObject({ kind: 'http', message: 'anthropic returned 400', detail: 'max_tokens: too large' })
    expect(client.createMessage).toHaveBeenCalledTimes(1)
  })

  it('sends the chosen effort with every request and leaves it out when unset', async () => {
    const client = { createMessage: vi.fn().mockResolvedValue(reply([{ type: 'text', text: 'hi' }])) } as unknown as AnthropicClient
    await createAnthropicCompanion({ client, model: 'claude-opus-5-5', effort: 'low', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('hey')
    expect(vi.mocked(client.createMessage).mock.calls[0][0]).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low' } })
    await createAnthropicCompanion({ client, model: 'claude-opus-5-5', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('hey')
    expect(vi.mocked(client.createMessage).mock.calls[1][0]).not.toHaveProperty('output_config')
  })

  it('runs tool calls and feeds results back until the model stops', async () => {
    const { client, companion } = companionWith([
      reply([{ type: 'text', text: 'adding it' }, { type: 'tool_use', id: 'tu1', name: 'create_task', input: { title: 'call plumber' } }], 'tool_use'),
      reply([{ type: 'text', text: 'done, it is in your inbox' }]),
    ], [{ role: 'user', text: 'hi', at: 't' }, { role: 'assistant', text: 'hello', at: 't' }])

    const result = await companion.send('add a task to call the plumber')
    expect(result).toMatchObject({ text: 'adding it\n\ndone, it is in your inbox', toolCalls: [{ name: 'create_task', ok: true }] })
    expect(result.actions).toEqual([{ id: 'tu1', tool: 'create_task', weight: 'light', title: 'add task "call plumber"', done: 'added task "call plumber"', status: 'done' }])
    expect(typeof result.undos.tu1).toBe('function')
    expect(result.pending).toBeUndefined()
    expect(actions.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'call plumber' }))

    const second = vi.mocked(client.createMessage).mock.calls[1][0]
    expect(second.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user'])
    expect(second.messages[4].content).toEqual([{ type: 'tool_result', tool_use_id: 'tu1', content: expect.stringContaining('"id":"n1"'), is_error: undefined }])
    expect(second.tools?.map((tool) => tool.name)).not.toContain('read_note')
  })

  it('holds a heavy action for approval and resumes the model once it is decided', async () => {
    const gated = fakeActions()
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'removing it' }, { type: 'tool_use', id: 'r1', name: 'list_tasks', input: {} }, { type: 'tool_use', id: 'd1', name: 'delete_task', input: { id: 't1' } }], 'tool_use'))
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'gone' }]))
    const companion = createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => gated })

    const first = await companion.send('delete the plumber task')
    expect(first.text).toBe('removing it')
    expect(first.actions).toEqual([{ id: 'd1', tool: 'delete_task', weight: 'heavy', title: 'delete task "call plumber"', done: 'deleted task "call plumber"', fields: [{ label: 'task', value: 'call plumber' }], status: 'pending' }])
    expect(first.pending?.ids).toEqual(['d1'])
    expect(gated.removeTask).not.toHaveBeenCalled()
    expect(client.createMessage).toHaveBeenCalledTimes(1)

    const decision = await first.pending!.decide('d1', true)
    expect(gated.removeTask).toHaveBeenCalledWith('t1')
    expect(decision.action.status).toBe('done')
    expect(typeof decision.undo).toBe('function')
    expect(decision.reply).toMatchObject({ text: 'gone', actions: [] })
    const resumed = vi.mocked(client.createMessage).mock.calls[1][0]
    expect(resumed.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user'])
    expect(resumed.messages[2].content).toEqual([
      { type: 'tool_result', tool_use_id: 'r1', content: expect.stringContaining('call plumber'), is_error: undefined },
      { type: 'tool_result', tool_use_id: 'd1', content: JSON.stringify({ id: 't1', title: 'call plumber' }), is_error: undefined },
    ])
    await expect(first.pending!.decide('d1', true)).rejects.toThrow('already decided')
  })

  it('keeps a card actionable after a newer message, running it without picking the old turn back up', async () => {
    const gated = fakeActions()
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce(reply([{ type: 'tool_use', id: 'd1', name: 'delete_task', input: { id: 't1' } }], 'tool_use'))
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'sure' }]))
    const companion = createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => gated })

    const first = await companion.send('delete the plumber task')
    await companion.send('and what is on today')
    const decision = await first.pending!.decide('d1', true)
    expect(gated.removeTask).toHaveBeenCalledWith('t1')
    expect(decision.action.status).toBe('done')
    expect(decision.reply).toBeUndefined()
    expect(client.createMessage).toHaveBeenCalledTimes(2)
  })

  it('tells the model when the user dismisses a card', async () => {
    const gated = fakeActions()
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce(reply([{ type: 'tool_use', id: 'f1', name: 'forget_memory', input: { name: 'gym' } }], 'tool_use'))
      .mockResolvedValueOnce(reply([{ type: 'text', text: 'kept it' }]))
    const vault = { listNotes: vi.fn(), readNote: vi.fn(async () => ({ content: '- [gym](gym.md) — mornings\n', sha: 'x' })), writeNote: vi.fn(), appendNote: vi.fn(), deleteNote: vi.fn() }
    const companion = createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => gated, vault })

    const first = await companion.send('forget the gym thing')
    expect(first.actions[0]).toMatchObject({ weight: 'heavy', title: 'forget memory "gym"', fields: [{ label: 'memory', value: 'memory/gym.md' }, { label: 'about', value: 'mornings' }], status: 'pending' })
    const decision = await first.pending!.decide('f1', false)
    expect(vault.deleteNote).not.toHaveBeenCalled()
    expect(decision.action.status).toBe('dismissed')
    expect(decision.reply?.text).toBe('kept it')
    const resumed = vi.mocked(client.createMessage).mock.calls[1][0]
    expect(resumed.messages[2].content).toEqual([{ type: 'tool_result', tool_use_id: 'f1', content: expect.stringContaining('dismissed'), is_error: true }])
  })

  it('replays settled actions into later turns so the model knows what happened', async () => {
    const { client, companion } = companionWith([reply([{ type: 'text', text: 'ok' }])], [
      { role: 'user', text: 'add milk', at: 't' },
      { role: 'assistant', text: 'added', at: 't', actions: [{ id: 'a', tool: 'create_task', weight: 'light', title: 'add task "milk"', done: 'added task "milk"', status: 'undone' }, { id: 'b', tool: 'delete_task', weight: 'heavy', title: 'delete task "eggs"', done: 'deleted task "eggs"', status: 'dismissed' }] },
    ])
    await companion.send('what happened?')
    const history = vi.mocked(client.createMessage).mock.calls[0][0].messages
    expect(history[1].content).toBe('added\n[added task "milk", then the user undid it]\n[delete task "eggs": the user dismissed it, not done]')
  })

  it('stops after the tool call cap', async () => {
    const endless = Array.from({ length: maxModelCalls + 1 }, () => reply([{ type: 'tool_use', id: 'x', name: 'list_goals', input: {} }], 'tool_use'))
    const { client, companion } = companionWith(endless)
    await expect(companion.send('loop')).rejects.toMatchObject({ kind: 'tool-cap' })
    expect(client.createMessage).toHaveBeenCalledTimes(maxModelCalls)
  })

  it('maps a rejected key to a plain message', async () => {
    const client = new AnthropicClient('bad', async () => new Response('nope', { status: 401 }))
    const companion = createAnthropicCompanion({ client, model: 'm', history: () => [], systemPrompt: () => '', actions: () => actions })
    await expect(companion.send('hi')).rejects.toMatchObject({ kind: 'auth', message: 'anthropic rejected the api key' })
  })
})

describe('bridge companion', () => {
  it('sends the system prompt only for a new session and keeps the session id', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: 'hello from claude code', sessionId: 'abc', isError: false })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ text: 'still here', sessionId: 'abc', isError: false })))
    let sessionId: string | undefined
    const companion = createBridgeCompanion({ client: new BridgeCompanionClient(undefined, fetcher), sessionId: () => sessionId, systemPrompt: () => 'sys', model: 'opus', effort: 'medium' })

    const first = await companion.send('hi')
    sessionId = first.sessionId
    await companion.send('again')
    const bodies = fetcher.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))
    expect(bodies[0]).toEqual({ text: 'hi', systemPrompt: 'sys', model: 'opus', effort: 'medium' })
    expect(bodies[1]).toEqual({ text: 'again', sessionId: 'abc', model: 'opus', effort: 'medium' })
    expect(fetcher.mock.calls[0][0]).toBe('http://127.0.0.1:47321/chat')
  })

  it('says a message never got through, so it can be sent again', async () => {
    const companion = createBridgeCompanion({ client: new BridgeCompanionClient(undefined, async () => { throw new TypeError('failed to fetch') }), sessionId: () => undefined, systemPrompt: () => '' })
    await expect(companion.send('hi')).rejects.toMatchObject({ kind: 'unreachable', untouched: true })
  })

  it('reports an unreachable bridge', async () => {
    const companion = createBridgeCompanion({ client: new BridgeCompanionClient(undefined, async () => { throw new TypeError('failed to fetch') }), sessionId: () => undefined, systemPrompt: () => '' })
    await expect(companion.send('hi')).rejects.toMatchObject({ kind: 'unreachable' })
  })

  it('asks the bridge to open a thread in session runner and passes its refusal on', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ id: 't1' })))
    await new BridgeCompanionClient(undefined, fetcher).openInSessionRunner('abc', 'plan my week')
    expect(fetcher.mock.calls[0][0]).toBe('http://127.0.0.1:47321/chat/open')
    expect(JSON.parse((fetcher.mock.calls[0][1] as RequestInit).body as string)).toEqual({ sessionId: 'abc', label: 'plan my week' })

    const down = new BridgeCompanionClient(undefined, async () => new Response(JSON.stringify({ error: 'session runner is not running' }), { status: 500 }))
    await expect(down.openInSessionRunner('abc', 'x')).rejects.toThrow('work bridge: session runner is not running')
  })
})

describe('companion prompt and store', () => {
  it('describes today, the vault conventions, and the honesty rule', () => {
    const prompt = buildSystemPrompt({ domain: 'personal', vaultAvailable: true, summary: {
      today: '2026-10-30', openCount: 3, availableMin: 60,
      dueToday: [{ id: 't1', title: 'call plumber', dueDate: '2026-10-30', completed: false, estimateMin: 15, priority: 2 }],
      overdue: [], thisWeek: [], suggested: [], goals: [{ id: 'g1', title: 'run a 5k', horizon: 'season', status: 'active' }], projects: [],
    } })
    expect(prompt).toContain('Today: 2026-10-30')
    expect(prompt).toContain('call plumber (id t1')
    expect(prompt).toContain('run a 5k (id g1')
    expect(prompt).toContain('HomeBase')
    expect(prompt).toContain('- [ ] text 📅 YYYY-MM-DD')
    expect(prompt).toContain('70 Goals/')
    expect(prompt).toContain('Never say a task, goal, or note change is done unless the tool returned ok')
    expect(buildSystemPrompt({ domain: 'work', vaultAvailable: false, summary: { today: 'd', openCount: 0, availableMin: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] } })).toContain('Hivemind vault is not reachable')
  })

  it('says how much time there is only when the user picked it or the calendar shows it', () => {
    const summary = { today: 'd', openCount: 2, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }
    const untold = buildSystemPrompt({ domain: 'work', vaultAvailable: false, summary })
    expect(untold).toContain('2 open tasks.')
    expect(untold).not.toMatch(/minutes available|calendar is clear|on the calendar/)
    expect(timeNowLine({})).toBe('')
    expect(timeNowLine({ availableMin: 30 })).toBe('The user set 30 minutes available right now.')
    expect(timeNowLine({ freeNow: { freeMin: 47, nextStart: '2026-11-25T15:00:00' } })).toBe('The calendar is clear for 47 minutes, until an event at 3pm.')
    expect(timeNowLine({ freeNow: { busyUntil: '2026-11-25T15:30:00' } })).toBe('The calendar has an event on now, until 3:30pm.')
    expect(timeNowLine({ freeNow: { freeMin: 200 } })).toBe("Nothing is on the calendar before 9pm, when the user's time for tasks ends, 200 minutes from now.")
    expect(timeNowLine({ freeNow: { dayOver: true } })).toBe("It is past 9pm, when the user's time for tasks ends for the day. Do not suggest starting tasks tonight unless they ask to.")
    // Picking a length after 9pm is the user going on.
    expect(timeNowLine({ availableMin: 30, freeNow: { dayOver: true } })).toBe('The user set 30 minutes available right now.')
    expect(buildSystemPrompt({ domain: 'personal', vaultAvailable: false, summary: { ...summary, availableMin: 120, freeNow: { freeMin: 47, nextStart: '2026-11-25T15:00:00' } } })).toContain('2 open tasks. The user set 120 minutes available right now. The calendar is clear for 47 minutes, until an event at 3pm.')
  })

  it('tells the model what it remembers and where memory lives', () => {
    const summary = { today: 'd', openCount: 0, availableMin: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }
    const personal = buildSystemPrompt({ domain: 'personal', vaultAvailable: true, summary, memoryIndex: '<!-- index -->\n- [gym](gym.md) — mornings\n' })
    expect(personal).toContain('What you remember about the user (memory/MEMORY.md):\n- [gym](gym.md) — mornings')
    expect(personal).toContain('save_memory')
    expect(buildSystemPrompt({ domain: 'personal', vaultAvailable: true, summary, memoryIndex: '' })).toContain('- nothing yet')
    expect(buildSystemPrompt({ domain: 'personal', vaultAvailable: true, summary })).toContain('could not be read this turn')
    const work = buildSystemPrompt({ domain: 'work', vaultAvailable: true, summary })
    expect(work).toContain('read 99 System/Memory/MEMORY.md at the start')
    expect(work).not.toContain('save_memory')
  })

  it('expires cards that were still waiting when the thread was stored', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
    const action = { id: 'a', tool: 'delete_task', weight: 'heavy' as const, title: 'delete task "x"', done: 'deleted task "x"', status: 'pending' as const }
    saveConversation('personal', { version: 1, id: 'c1', turns: [{ role: 'assistant', text: '', at: 'now', actions: [action, { ...action, id: 'b', status: 'done' }] }] }, store)
    expect(loadHistory('personal', store)[0].turns[0].actions?.map((item) => item.status)).toEqual(['expired', 'done'])
  })

  it('round-trips and trims the conversation', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
    const turns = Array.from({ length: 45 }, (_, index) => ({ role: index % 2 ? 'assistant' as const : 'user' as const, text: `t${index}`, at: 'now' }))
    saveConversation('work', { version: 1, id: 'c1', turns, sessionId: 'abc' }, store)
    const [loaded] = loadHistory('work', store)
    expect(loaded.turns).toHaveLength(40)
    expect(loaded.turns[0].text).toBe('t5')
    expect(loaded.sessionId).toBe('abc')
    clearHistory('work', store)
    expect(loadHistory('work', store)).toEqual([])
    expect(loadHistory('personal', { ...store, getItem: () => 'garbage' })).toEqual([])
  })

  it('keeps every thread, newest first, and deletes one at a time', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
    const turn = (text: string, at: string) => ({ role: 'user' as const, text, at })
    saveConversation('personal', { version: 1, id: 'old', turns: [turn('plan my week', '2026-11-01T09:00:00.000Z')] }, store)
    saveConversation('personal', { version: 1, id: 'new', turns: [turn('what is on today', '2026-11-05T09:00:00.000Z')] }, store)
    saveConversation('personal', { version: 1, id: 'empty', turns: [] }, store)
    expect(loadHistory('personal', store).map((item) => item.id)).toEqual(['new', 'old'])
    // Saving again replaces the earlier copy instead of adding a second one.
    saveConversation('personal', { version: 1, id: 'old', turns: [turn('plan my week', '2026-11-01T09:00:00.000Z'), { role: 'assistant', text: 'sure', at: '2026-11-06T09:00:00.000Z' }] }, store)
    expect(loadHistory('personal', store).map((item) => item.id)).toEqual(['old', 'new'])
    expect(conversationTitle(loadHistory('personal', store)[0])).toBe('plan my week')
    deleteConversation('personal', 'old', store)
    expect(loadHistory('personal', store).map((item) => item.id)).toEqual(['new'])
  })

  it('folds the single thread from before history into the list once', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
    data.set('my-brain.work.companion.v1', JSON.stringify({ version: 1, turns: [{ role: 'user', text: 'hello', at: '2026-11-04T09:00:00.000Z' }], sessionId: 's1' }))
    const [folded] = loadHistory('work', store)
    expect(folded.sessionId).toBe('s1')
    expect(folded.id).toBeTruthy()
    expect(data.has('my-brain.work.companion.v1')).toBe(false)
    expect(data.has(historyStorageKey('work'))).toBe(true)
    expect(loadHistory('work', store)).toHaveLength(1)
  })
})

describe('sending a failed message again', () => {
  const asked: CompanionTurn = { role: 'user', text: 'add milk', at: '2026-12-10T12:00:00.000Z' }
  const failed: CompanionTurn = { role: 'assistant', text: 'network request failed', at: '2026-12-10T12:00:01.000Z', error: true, retry: true }
  const at = new Date(failed.at).getTime()

  it('marks a failure that came before anything was done, and not one that came after a task was made', async () => {
    const offline = { createMessage: vi.fn().mockRejectedValue(new TypeError('failed to fetch')) } as unknown as AnthropicClient
    await expect(createAnthropicCompanion({ client: offline, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('add milk')).rejects.toMatchObject({ kind: 'unreachable', untouched: true })
    const midway = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(midway.createMessage)
      .mockResolvedValueOnce(reply([{ type: 'tool_use', id: 'tu1', name: 'create_task', input: { title: 'milk' } }], 'tool_use'))
      .mockRejectedValueOnce(new TypeError('failed to fetch'))
    await expect(createAnthropicCompanion({ client: midway, model: 'm', history: () => [], systemPrompt: () => 'sys', actions: () => actions }).send('add milk')).rejects.toMatchObject({ kind: 'unreachable', untouched: false })
  })

  it('offers the last message when it failed whole, and nothing once the thread has moved on', () => {
    expect(resendable([asked, failed])).toBe(asked)
    expect(resendable([asked, { ...failed, retry: undefined }])).toBeUndefined()
    expect(resendable([asked, failed, { ...asked, text: 'never mind' }])).toBeUndefined()
    expect(resendable([{ ...asked, relayId: 'r1' }, failed])).toBeUndefined()
  })

  it('does not offer a message whose photo is no longer here', () => {
    const photo = { name: 'receipt.png', kind: 'image' as const, mediaType: 'image/png' }
    expect(resendable([{ ...asked, attachments: [photo] }, failed])).toBeUndefined()
    expect(resendable([{ ...asked, attachments: [{ ...photo, data: 'AAAA' }] }, failed])).toBeDefined()
  })

  it('goes again by itself only while the failure is fresh', () => {
    expect(resendsItself([asked, failed], at + 60_000)).toBe(true)
    expect(resendsItself([asked, failed], at + resendWithinMs + 1)).toBe(false)
    expect(resendable([asked, failed])).toBe(asked)
  })
})

describe('the work chat and the claude kept waiting for it', () => {
  const empty = { openCount: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }
  const task = { id: 't1', title: 'write the review', estimateMin: 30, priority: 2, dueDate: '2026-12-11' }
  const monday = { ...empty, today: '2026-12-07' }
  const thursday = { ...empty, today: '2026-12-10', openCount: 4, dueToday: [task], freeNow: { freeMin: 47, nextStart: '2026-12-10T15:00:00' }, goals: [{ id: 'g1', title: 'ship it', horizon: 'quarter' }], projects: [{ id: 'p1', title: 'Lab upgrade', mode: 'active' }] }

  it('keeps the rules the same whatever the day and the tasks are, so a process started earlier still fits', () => {
    const before = buildWorkPrompt({ summary: monday as never, userName: 'Sam', canBlockTime: true })
    const after = buildWorkPrompt({ summary: thursday as never, userName: 'Sam', canBlockTime: true })
    expect(after.rules).toBe(before.rules)
    expect(after.rules).not.toContain('2026')
    expect(after.rules).not.toContain('open tasks')
    expect(after.rules).toContain('Space: work.')
    expect(after.rules).toContain('<block-time')
    expect(after.rules).toContain('between <plan> tags')
  })

  it('sends a change to the app to the personal chat, and saves no note in its place', () => {
    const { rules } = buildWorkPrompt({ summary: monday as never })
    expect(rules).toContain('a request to change the app, not something to remember')
    expect(rules).toContain('`report issues`')
    expect(rules).toContain('Do not save a memory or a note to stand in for the change')
  })

  it('puts the day and the plan as it is now in what goes with the first message', () => {
    const { plan } = buildWorkPrompt({ summary: thursday as never })
    expect(plan.startsWith('<plan>\nToday: 2026-12-10 (local date).')).toBe(true)
    expect(plan.endsWith('\n</plan>')).toBe(true)
    expect(plan).toContain('4 open tasks. The calendar is clear for 47 minutes, until an event at 3pm.')
    expect(plan).toContain('- write the review (id t1 · due 2026-12-11, 30m, p2)')
    expect(plan).toContain('- ship it (id g1, quarter)')
    expect(plan).toContain('- Lab upgrade (id p1, mode active)')
  })

  it('sends the plan with a new thread and not with one carried on', async () => {
    const sent: Record<string, unknown>[] = []
    const client = { chat: async (request: Record<string, unknown>) => { sent.push(request); return { text: 'ok', sessionId: 's1', isError: false } } } as unknown as BridgeCompanionClient
    let sessionId: string | undefined
    const companion = createBridgeCompanion({ client, sessionId: () => sessionId, systemPrompt: () => 'rules', plan: () => '<plan>now</plan>' })
    await companion.send('hi')
    sessionId = 's1'
    await companion.send('and then')
    expect(sent[0]).toMatchObject({ text: 'hi', systemPrompt: 'rules', context: '<plan>now</plan>' })
    expect(sent[1].systemPrompt).toBeUndefined()
    expect('context' in sent[1]).toBe(false)
  })
})
