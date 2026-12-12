import { describe, expect, it, vi } from 'vitest'
import chat from '../companion/ChatView.tsx?raw'
import { describeAction } from '../companion/actions'
import { buildSystemPrompt } from '../companion/companionPrompt'
import { createAnthropicCompanion } from '../companion/companion'
import type { AnthropicClient } from '../companion/anthropicClient'
import { companionTools, executeTool, type CompanionActions, type PlanSummary } from '../companion/companionTools'
import { syncedFields } from '../settingsSync'
import { GitHubIssues, issueBodyLimit, forgetReportingForReload, mayReportIssues, reportingOn, switchReporting, issueProgress, issuesAsking, waitingLabel, shownIssues, quickReplies, yourCall, type IssueStore, type TrackedIssue } from './issues'

const actions = {} as CompanionActions
const summary: PlanSummary = { today: '2026-11-25', openCount: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }
const now = new Date(2026, 10, 25, 15)

function issue(over: Partial<TrackedIssue>): TrackedIssue {
  return { app: 'my-brain', number: 1, title: 'x', url: 'https://github.com/chase-grey/my-brain/issues/1', state: 'open', labels: ['from-app', 'auto-fix'], closedAt: '', ...over }
}

type Call = { method: string; url: string; body?: Record<string, unknown> }

function fakeGitHub(answer: (call: Call) => { status?: number; json?: unknown } = () => ({})) {
  const calls: Call[] = []
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = { method: init?.method ?? 'GET', url: String(input).replace('https://api.github.com', ''), ...(init?.body ? { body: JSON.parse(String(init.body)) as Record<string, unknown> } : {}) }
    calls.push(call)
    const { status = 200, json = {} } = answer(call)
    return new Response(status === 204 ? null : JSON.stringify(json), { status })
  }) as typeof fetch
  return { calls, issues: new GitHubIssues('token', fetcher) }
}

describe('reporting an issue from chat', () => {
  it('is offered only when there is an issue token', () => {
    expect(companionTools({ hasVault: false }).map((tool) => tool.name)).not.toContain('report_issue')
    expect(companionTools({ hasVault: false, hasIssues: true }).map((tool) => tool.name)).toContain('report_issue')
  })

  it('is only ever for the owner, in the personal space', () => {
    expect(mayReportIssues({ domain: 'personal', owner: true, token: 'token' })).toBe(true)
    // Someone else's device, even holding a token that came over in a setup link.
    expect(mayReportIssues({ domain: 'personal', owner: false, token: 'token' })).toBe(false)
    expect(mayReportIssues({ domain: 'work', owner: true, token: 'token' })).toBe(false)
    expect(mayReportIssues({ domain: 'personal', owner: true, token: '' })).toBe(false)
  })

  it('is filed on the ask, with no card to approve, as workout tracker\'s coach files one', async () => {
    const description = await describeAction('report_issue', { app: 'my-mail', title: 'archive leaves the thread open', body: 'after archive the thread stays on screen.\nit should go back to the inbox.' }, { actions })
    expect(description).toEqual({
      weight: 'light',
      title: 'file issue "archive leaves the thread open"',
      done: 'filed issue "archive leaves the thread open"',
      fields: [{ label: 'app', value: 'my mail' }, { label: 'issue', value: 'after archive the thread stays on screen.\nit should go back to the inbox.' }],
    })
    const prompt = buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true })
    expect(prompt).toContain('nothing for them to approve')
    expect(prompt).not.toContain('waits on a card')
    expect(JSON.stringify(companionTools({ hasVault: false, hasIssues: true }).find((item) => item.name === 'report_issue'))).not.toContain('approves')
  })

  it('files exactly what was written, for any of the apps, and nothing else', async () => {
    const file = vi.fn(async () => ({ number: 12, url: 'https://github.com/chase-grey/my-mail/issues/12' }))
    const issues = { file } as unknown as IssueStore
    const outcome = await executeTool('report_issue', { app: 'my-mail', title: 'archive leaves the thread open', body: 'it should go back to the inbox' }, { actions, issues })
    expect(outcome.ok).toBe(true)
    expect(file).toHaveBeenCalledWith('my-mail', 'archive leaves the thread open', 'it should go back to the inbox')
    expect(outcome.ok && outcome.content).toContain('"number":12')

    expect(await executeTool('report_issue', { app: 'workout-tracker', title: 'squat log loses the weight', body: 'the weight goes back to zero' }, { actions, issues })).toMatchObject({ ok: true })
    expect(file).toHaveBeenLastCalledWith('workout-tracker', 'squat log loses the weight', 'the weight goes back to zero')
    expect(await executeTool('report_issue', { app: 'my-notes', title: 'x', body: 'y' }, { actions, issues })).toEqual({ ok: false, error: 'app must be one of my-brain, my-mail, workout-tracker' })
    // A report too long to file whole is refused, so what goes up is never a cut version of what was written.
    expect((await executeTool('report_issue', { app: 'my-brain', title: 'x', body: 'y'.repeat(issueBodyLimit + 1) }, { actions, issues })).ok).toBe(false)
    expect(await executeTool('report_issue', { app: 'my-brain', title: 'x', body: 'y' }, { actions })).toEqual({ ok: false, error: 'report issues is off' })
    expect(file).toHaveBeenCalledTimes(2)
  })

  it('asks for a short confirmation once filed: the number, never the body again', async () => {
    const issues = { file: vi.fn(async () => ({ number: 16, url: 'u' })) } as unknown as IssueStore
    const outcome = await executeTool('report_issue', { app: 'my-brain', title: 'replies run long', body: 'the body of the report' }, { actions, issues })
    const content = outcome.ok ? outcome.content : ''
    expect(content).toContain('filed #16')
    expect(content).not.toContain('the body of the report')
    expect(content).not.toContain('pull request')
    const prompt = buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true })
    expect(prompt).toContain('at most a one-line summary')
    expect(prompt).toContain('never restate the issue')
    expect(prompt).toContain('a line or two by default')
  })

  it('offers workout tracker as a third app, named plainly', async () => {
    const tool = companionTools({ hasVault: false, hasIssues: true }).find((item) => item.name === 'report_issue')
    expect(JSON.stringify(tool?.input_schema)).toContain('"workout-tracker"')
    const description = await describeAction('report_issue', { app: 'workout-tracker', title: 'timer stops', body: 'the rest timer stops when the screen locks' }, { actions })
    expect(description?.weight).toBe('light')
    expect(description?.fields).toContainEqual({ label: 'app', value: 'workout tracker' })
    expect(buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true })).toContain('workout-tracker')
  })

  it('tells the model about it only with a token, and to keep personal things out', () => {
    const withIssues = buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true })
    expect(withIssues).toContain('report_issue')
    expect(withIssues).toContain('public')
    expect(buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false })).not.toContain('report_issue')
    expect(buildSystemPrompt({ domain: 'work', summary, vaultAvailable: false })).not.toContain('report_issue')
  })

  it('leaves report issues on for the open chat: only its switch changes it, never a filed report', () => {
    // Drawn anew (screen left, dock changed), the chat picks up what the switch was left at.
    expect(chat).toContain('const [reporting, setReporting] = useState(reportingOn)')
    // The switch changes it, and so does approving the card a report asked for while it was off, which only turns it on.
    expect(chat.match(/setReporting\(/g)).toHaveLength(1)
    expect(chat.match(/switchReporting\(/g)).toHaveLength(1)
    expect(chat.match(/changeReporting\(/g)).toHaveLength(2)
    expect(chat).toContain('onChange={(event) => changeReporting(event.target.checked)}')
    expect(chat).toContain('canReport && !reporting ? () => { changeReporting(true); return new GitHubIssues(issueToken) } : undefined')
    expect(chat).toContain('offerReporting: () => offerReportingRef.current')
  })

  it('keeps the report issues switch as it was set while the app stays open', () => {
    expect(reportingOn()).toBe(false)
    switchReporting(true)
    expect(reportingOn()).toBe(true)
    switchReporting(false)
    expect(reportingOn()).toBe(false)
  })

  it('keeps report issues on through a reload while he is away, and off again once the app is closed', () => {
    const session = new Map<string, string>()
    const store = { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => void session.set(key, value), removeItem: (key: string) => void session.delete(key) }
    switchReporting(true, store)
    // Off screen on another tab, the app reloads onto an update: the switch comes back on.
    forgetReportingForReload()
    expect(reportingOn(store)).toBe(true)
    // Closing the app empties the session's storage: it opens off.
    forgetReportingForReload()
    expect(reportingOn({ getItem: () => null, setItem: () => {}, removeItem: () => {} })).toBe(false)
    // Turned off by the switch, it stays off through a reload.
    switchReporting(true, store)
    switchReporting(false, store)
    forgetReportingForReload()
    expect(reportingOn(store)).toBe(false)
    forgetReportingForReload()
  })

  it('while the switch is off, asks once on a short card, and approving turns it on and files the report as asked', async () => {
    const file = vi.fn(async () => ({ number: 63, url: 'u' }))
    let on = false
    const turnOn = vi.fn(() => { on = true; return { file } as unknown as IssueStore })
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    const input = { app: 'my-brain', title: 'chat runs long', body: 'replies run past the screen' }
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'tool_use', id: 'r1', name: 'report_issue', input }], stop_reason: 'tool_use' })
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'text', text: 'filed #63' }], stop_reason: 'end_turn' })
    const companion = createAnthropicCompanion({
      client, model: 'claude-sonnet-5-5', history: () => [], systemPrompt: () => 'sys', actions: () => actions,
      issues: () => undefined, offerReporting: () => on ? undefined : turnOn,
    })
    const first = await companion.send('report that the chat runs long')
    // The model is given the tool while the switch is off, so it can ask, rather than explaining the switch.
    expect(vi.mocked(client.createMessage).mock.calls[0][0].tools?.map((tool) => tool.name)).toContain('report_issue')
    expect(first.actions).toEqual([expect.objectContaining({ tool: 'report_issue', weight: 'heavy', status: 'pending', title: 'turn on report issues and file it', fields: [{ label: 'issue', value: 'chat runs long' }] })])
    expect(file).not.toHaveBeenCalled()
    expect(turnOn).not.toHaveBeenCalled()

    const decision = await first.pending!.decide('r1', true)
    expect(turnOn).toHaveBeenCalledTimes(1)
    expect(file).toHaveBeenCalledWith('my-brain', 'chat runs long', 'replies run past the screen')
    expect(decision.action).toMatchObject({ status: 'done', done: 'filed issue "chat runs long"' })
    expect(decision.reply?.text).toBe('filed #63')
  })

  it('files nothing and leaves the switch off when the card is dismissed', async () => {
    const file = vi.fn()
    const turnOn = vi.fn(() => ({ file }) as unknown as IssueStore)
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'tool_use', id: 'r1', name: 'report_issue', input: { app: 'my-brain', title: 'x', body: 'y' } }], stop_reason: 'tool_use' })
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' })
    const first = await createAnthropicCompanion({ client, model: 'claude-sonnet-5-5', history: () => [], systemPrompt: () => 'sys', actions: () => actions, offerReporting: () => turnOn }).send('report it')
    expect((await first.pending!.decide('r1', false)).action.status).toBe('dismissed')
    expect(turnOn).not.toHaveBeenCalled()
    expect(file).not.toHaveBeenCalled()
  })

  it('files on the ask with no card while the switch is on, and offers nothing to anyone who may not report', async () => {
    const file = vi.fn(async () => ({ number: 5, url: 'u' }))
    const client = { createMessage: vi.fn() } as unknown as AnthropicClient
    vi.mocked(client.createMessage)
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'tool_use', id: 'r1', name: 'report_issue', input: { app: 'my-brain', title: 'x', body: 'y' } }], stop_reason: 'tool_use' })
      .mockResolvedValueOnce({ id: 'm', content: [{ type: 'text', text: 'filed #5' }], stop_reason: 'end_turn' })
    const reply = await createAnthropicCompanion({ client, model: 'claude-sonnet-5-5', history: () => [], systemPrompt: () => 'sys', actions: () => actions, issues: () => ({ file }) as unknown as IssueStore, offerReporting: () => undefined }).send('report it')
    expect(reply.pending).toBeUndefined()
    expect(reply.actions[0]).toMatchObject({ weight: 'light', status: 'done' })
    expect(file).toHaveBeenCalledTimes(1)

    const other = { createMessage: vi.fn(async () => ({ id: 'm', content: [{ type: 'text' as const, text: 'hi' }], stop_reason: 'end_turn' })) } as unknown as AnthropicClient
    await createAnthropicCompanion({ client: other, model: 'claude-sonnet-5-5', history: () => [], systemPrompt: () => 'sys', actions: () => actions, offerReporting: () => undefined }).send('hi')
    expect(vi.mocked(other.createMessage).mock.calls[0][0].tools?.map((tool) => tool.name)).not.toContain('report_issue')
  })

  it('tells the model, while the switch is off, to call the tool for its card rather than explain the switch', () => {
    const off = buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesOff: true })
    expect(off).toContain('report_issue')
    expect(off).toContain('one short card to turn it on')
    expect(off).toContain('do not say it is off')
    expect(off).toContain('public')
    expect(off).not.toContain('nothing for them to approve')
    // On wins: the card is only for while it is off.
    expect(buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true, issuesOff: true })).not.toContain('one short card')
  })

  it('carries the issue token to the other devices with the other keys', () => {
    expect(syncedFields).toContain('issueToken')
  })
})

describe('github issues', () => {
  it('files to the app\'s repo with the labels the fixer looks for, then locks the thread', async () => {
    const { calls, issues } = fakeGitHub((call) => call.url.endsWith('/issues') ? { status: 201, json: { number: 7, html_url: 'https://github.com/chase-grey/my-mail/issues/7' } } : { status: 204 })
    expect(await issues.file('my-mail', '  search   misses drafts ', 'drafts never show up in search')).toEqual({ number: 7, url: 'https://github.com/chase-grey/my-mail/issues/7' })
    expect(calls).toEqual([
      { method: 'POST', url: '/repos/chase-grey/my-mail/issues', body: { title: 'search misses drafts', body: 'drafts never show up in search', labels: ['from-app', 'auto-fix'] } },
      { method: 'PUT', url: '/repos/chase-grey/my-mail/issues/7/lock', body: { lock_reason: 'off-topic' } },
    ])
  })

  it('counts the report as filed when only the lock fails', async () => {
    const { issues } = fakeGitHub((call) => call.url.endsWith('/lock') ? { status: 403 } : { status: 201, json: { number: 7, html_url: 'u' } })
    expect((await issues.file('my-brain', 'x', 'y')).number).toBe(7)
  })

  it('says in plain words when the token is refused or cannot reach the repo', async () => {
    await expect(fakeGitHub(() => ({ status: 401 })).issues.file('my-brain', 'x', 'y')).rejects.toThrow('github rejected the issue token')
    await expect(fakeGitHub(() => ({ status: 404 })).issues.list()).rejects.toThrow('the issue token cannot reach chase-grey/my-brain')
  })

  it('files a workout tracker issue to its own repo', async () => {
    const { calls, issues } = fakeGitHub((call) => call.url.endsWith('/issues') ? { status: 201, json: { number: 9, html_url: 'https://github.com/chase-grey/workout-tracker/issues/9' } } : { status: 204 })
    expect((await issues.file('workout-tracker', 'timer stops', 'the rest timer stops')).number).toBe(9)
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual(['POST /repos/chase-grey/workout-tracker/issues', 'PUT /repos/chase-grey/workout-tracker/issues/9/lock'])
  })

  it('still lists the other repos when the token cannot reach one of them', async () => {
    const { issues } = fakeGitHub((call) => call.url.includes('workout-tracker') ? { status: 404 } : { json: call.url.includes('my-mail') ? [] : [
      { number: 3, title: 'wheel clips', html_url: 'u3', state: 'open', closed_at: null, labels: [] },
    ] })
    expect((await issues.list()).map((item) => item.number)).toEqual([3])
  })

  it('lists what the app filed in every repo, without the pull requests', async () => {
    const { calls, issues } = fakeGitHub((call) => ({ json: call.url.includes('my-mail') || call.url.includes('workout-tracker') ? [] : [
      { number: 3, title: 'wheel clips', html_url: 'u3', state: 'open', closed_at: null, labels: [{ name: 'from-app' }, { name: 'needs-input' }] },
      { number: 4, title: 'a fix', html_url: 'u4', state: 'open', closed_at: null, labels: [], pull_request: {} },
    ] }))
    expect(await issues.list()).toEqual([{ app: 'my-brain', number: 3, title: 'wheel clips', url: 'u3', state: 'open', labels: ['from-app', 'needs-input'], closedAt: '' }])
    expect(calls.map((call) => call.url)).toEqual(['/repos/chase-grey/my-brain/issues?labels=from-app&state=all&per_page=50&sort=created&direction=desc', '/repos/chase-grey/my-mail/issues?labels=from-app&state=all&per_page=50&sort=created&direction=desc', '/repos/chase-grey/workout-tracker/issues?labels=from-app&state=all&per_page=50&sort=created&direction=desc'])
  })

  it('reads the fixer\'s question off the newest comment and hands the issue back with the answer', async () => {
    const { calls, issues } = fakeGitHub((call) => call.method === 'GET' ? { json: [{ body: 'old' }, { body: '**Auto-fix needs a bit more to go on:**\n\nwhich screen?' }] } : {})
    expect(await issues.question({ app: 'my-brain', number: 3 })).toBe('which screen?')
    await issues.answer({ app: 'my-brain', number: 3 }, ' the progress screen ')
    expect(calls.slice(1)).toEqual([
      { method: 'POST', url: '/repos/chase-grey/my-brain/issues/3/comments', body: { body: '**Answer from the app:**\n\nthe progress screen' } },
      { method: 'DELETE', url: '/repos/chase-grey/my-brain/issues/3/labels/needs-input' },
      { method: 'POST', url: '/repos/chase-grey/my-brain/issues/3/labels', body: { labels: ['auto-fix'] } },
    ])
  })
})

describe('quick replies to the fixer', () => {
  it('takes a short list it gives as the choices, and always offers your call last', () => {
    expect(quickReplies('Which screen should it go on?\n\n1. **Today**\n2. Tasks.\n- Today')).toEqual([
      { label: 'Today', answer: 'Today' },
      { label: 'Tasks', answer: 'Tasks' },
      yourCall,
    ])
  })

  it('does not take a list of questions as answers', () => {
    expect(quickReplies('1. Which screen should it go on?\n2. Should it show on work too?')).toEqual([yourCall])
  })

  it('offers yes and no for one question answered that way', () => {
    expect(quickReplies('Should it show in the work space too?').map((reply) => reply.label)).toEqual(['yes', 'no', 'your call'])
    expect(quickReplies('Which screen should it go on?').map((reply) => reply.label)).toEqual(['your call'])
  })

  it('sends a quick reply as an answer, which hands the issue back to the fixer', async () => {
    const calls: { method: string; url: string; body?: unknown }[] = []
    const issues = new GitHubIssues('t', async (input, init) => {
      calls.push({ method: init?.method ?? 'GET', url: String(input).replace('https://api.github.com', ''), ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) })
      return new Response(null, { status: 204 })
    })
    await issues.answer({ app: 'my-brain', number: 7 }, yourCall.answer)
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'POST /repos/chase-grey/my-brain/issues/7/comments',
      'DELETE /repos/chase-grey/my-brain/issues/7/labels/needs-input',
      'POST /repos/chase-grey/my-brain/issues/7/labels',
    ])
    expect(calls[2].body).toEqual({ labels: ['auto-fix'] })
  })
})

describe('where an issue stands', () => {
  it('reads the fixer\'s labels, and what waits on the user first', () => {
    expect(issueProgress(issue({}), now)).toBe('open')
    expect(issueProgress(issue({ labels: ['autofix-running'] }), now)).toBe('working')
    expect(issueProgress(issue({ labels: ['autofix-running', 'needs-input'] }), now)).toBe('asks')
    expect(issueProgress(issue({ labels: ['autofix-review'] }), now)).toBe('review')
    expect(issueProgress(issue({ labels: ['autofix-failed'] }), now)).toBe('stalled')
    expect(issueProgress(issue({ state: 'closed', closedAt: new Date(2026, 10, 25, 9).toISOString() }), now)).toBe('completed')
    expect(issueProgress(issue({ state: 'closed', closedAt: new Date(2026, 10, 24, 23).toISOString() }), now)).toBe('closed')
  })

  it('shows what is open and what was fixed today, and lets older closed issues go', () => {
    const list = [
      issue({ number: 1, state: 'closed', closedAt: new Date(2026, 10, 20).toISOString() }),
      issue({ number: 2 }),
      issue({ number: 3, state: 'closed', closedAt: new Date(2026, 10, 25, 9).toISOString() }),
      issue({ number: 4, labels: ['autofix-review'] }),
      issue({ number: 5, labels: ['needs-input'] }),
    ]
    expect(shownIssues(list, now).map((item) => item.number)).toEqual([5, 4, 2, 3])
    // Only a question waits at the top of settings; a fix in review does not.
    expect(issuesAsking(list, now).map((item) => item.number)).toEqual([5])
    expect(waitingLabel(1)).toBe('issue waiting')
    expect(waitingLabel(3)).toBe('3 issues waiting')
    // Sixty closed reports from past weeks leave nothing on the screen.
    expect(shownIssues(Array.from({ length: 60 }, (_, index) => issue({ number: index, state: 'closed', closedAt: new Date(2026, 10, 1).toISOString() })), now)).toEqual([])
  })
})
