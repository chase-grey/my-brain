/**
 * Reports filed from the chat as GitHub issues. The fixer on the work pc (scripts/autofix.mjs in each app's repo)
 * picks up the ones this account filed and answers each with a pull request.
 *
 * The app talks to GitHub itself, with a token of its own kept in settings: issues only, on these repos only. It is
 * not the vault token, which can write files; a token that could write to these repos would deploy whatever it pushed.
 */
export const issueApps = ['my-brain', 'my-mail', 'workout-tracker'] as const
export type IssueApp = typeof issueApps[number]

export const issueRepos: Record<IssueApp, string> = { 'my-brain': 'chase-grey/my-brain', 'my-mail': 'chase-grey/my-mail', 'workout-tracker': 'chase-grey/workout-tracker' }
export const issueAppNames: Record<IssueApp, string> = { 'my-brain': 'my brain', 'my-mail': 'my mail', 'workout-tracker': 'workout tracker' }

/** The labels scripts/autofix.mjs reads and sets. */
export const appLabel = 'from-app'
export const fixLabel = 'auto-fix'
const workingLabel = 'autofix-running'
const asksLabel = 'needs-input'
const reviewLabel = 'autofix-review'
const stalledLabel = 'autofix-failed'

export const issueTitleLimit = 120
/**
 * Who the chat may file an issue for: the owner, in the personal space, with an issue token. Anyone else's chat is never
 * given the tool or told about it, whatever their settings hold.
 */
export function mayReportIssues({ domain, owner, token }: { domain: 'personal' | 'work'; owner: boolean; token: string }): boolean {
  return domain === 'personal' && owner && token.length > 0
}

/**
 * The chat's `report issues` switch. Kept here rather than in the chat itself, which is drawn anew whenever its screen
 * is left or it moves in or out of the dock: that put the switch back off without him touching it. It is also kept in
 * the session's storage, since the app reloads onto an update while it is off screen (`appUpdate.ts`), which is just
 * when he has gone to another screen or app; that storage lasts through a reload and goes when the app is closed. It
 * starts off when the app opens and only the switch changes it.
 */
type SwitchStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const reportSwitchKey = 'chat.reportIssues'

function sessionStore(): SwitchStore | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}

let reportSwitch: boolean | undefined

export function reportingOn(store: SwitchStore | undefined = sessionStore()): boolean {
  if (reportSwitch === undefined) {
    try {
      reportSwitch = store?.getItem(reportSwitchKey) === 'on'
    } catch {
      reportSwitch = false
    }
  }
  return reportSwitch
}

export function switchReporting(on: boolean, store: SwitchStore | undefined = sessionStore()): void {
  reportSwitch = on
  try {
    if (on) store?.setItem(reportSwitchKey, 'on')
    else store?.removeItem(reportSwitchKey)
  } catch {
    // Storage refused: the switch still holds until the page reloads.
  }
}

/** For tests: as if the page had just loaded. */
export function forgetReportingForReload(): void {
  reportSwitch = undefined
}

export const issueBodyLimit = 4000

export type TrackedIssue = {
  app: IssueApp
  number: number
  title: string
  url: string
  state: 'open' | 'closed'
  labels: string[]
  /** ISO close time, or '' while open. */
  closedAt: string
}

/** How far along an issue is: asks and review wait on the user, completed is a fix that landed today. */
export type IssueProgress = 'asks' | 'review' | 'working' | 'open' | 'stalled' | 'completed' | 'closed'

const progressOrder: IssueProgress[] = ['asks', 'review', 'working', 'open', 'stalled', 'completed', 'closed']

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function issueProgress(issue: TrackedIssue, now: Date = new Date()): IssueProgress {
  if (issue.state === 'closed') {
    const closed = issue.closedAt ? new Date(issue.closedAt) : undefined
    return closed && !Number.isNaN(closed.getTime()) && sameLocalDay(closed, now) ? 'completed' : 'closed'
  }
  // The fixer swaps labels one call at a time, so an issue caught between two reads as the one that waits on the user.
  if (issue.labels.includes(asksLabel)) return 'asks'
  if (issue.labels.includes(reviewLabel)) return 'review'
  if (issue.labels.includes(workingLabel)) return 'working'
  if (issue.labels.includes(stalledLabel)) return 'stalled'
  return 'open'
}

/** What settings lists: everything still open and what was fixed today, the ones waiting on the user first. Older closed issues are left to GitHub. */
export function shownIssues(issues: TrackedIssue[], now: Date = new Date()): TrackedIssue[] {
  const rank = (issue: TrackedIssue) => progressOrder.indexOf(issueProgress(issue, now))
  return issues.filter((issue) => issueProgress(issue, now) !== 'closed').sort((a, b) => rank(a) - rank(b))
}

/** The issues with a question from the fixer waiting on an answer: what the top of settings shows (issue #85). */
export function issuesAsking(issues: TrackedIssue[], now: Date = new Date()): TrackedIssue[] {
  return issues.filter((issue) => issueProgress(issue, now) === 'asks')
}

/** What the top of settings is titled while issues ask. */
export function waitingLabel(count: number): string {
  return count === 1 ? 'issue waiting' : `${count} issues waiting`
}

/** A quick reply: what its button says, and what goes on the thread when it is tapped. */
export type QuickReply = { label: string; answer: string }

/** Always offered: the fixer goes ahead on the assumption it would have made. */
export const yourCall: QuickReply = { label: 'your call', answer: 'Your call: go ahead with the assumption you think fits best.' }

const quickReplyLimit = 60
const listItem = /^\s*(?:[-*•]|\d+[.)]|[a-z][.)])\s+(.+)$/i
const yesNoStart = /^(?:is|are|was|should|shall|do|does|did|can|could|would|will|may|must|has|have|want)\b/i

function plainOption(text: string): string {
  return text.replace(/\*\*|__|`/g, '').replace(/^["“']|["”']$/g, '').trim().replace(/[.;,]$/, '').trim()
}

/**
 * The answers to offer as buttons under a question from the fixer. A short list it gives (`- on today`, `1. tasks`) is
 * taken as the choices; a list of questions is not. One question that is answered yes or no gets those two. `your call`
 * is always last, so a question never has to be typed out to be answered.
 */
export function quickReplies(question: string): QuickReply[] {
  const lines = question.split('\n').map((line) => line.trim()).filter(Boolean)
  const options: string[] = []
  for (const line of lines) {
    const item = listItem.exec(line)
    if (!item) continue
    const option = plainOption(item[1])
    if (!option || option.endsWith('?') || option.length > quickReplyLimit) continue
    if (!options.some((seen) => seen.toLowerCase() === option.toLowerCase())) options.push(option)
  }
  const replies: QuickReply[] = options.slice(0, 5).map((option) => ({ label: option, answer: option }))
  if (replies.length === 0) {
    const asked = lines.filter((line) => line.endsWith('?'))
    if (asked.length === 1 && lines.length <= 2 && yesNoStart.test(plainOption(asked[0].replace(listItem, '$1')))) {
      replies.push({ label: 'yes', answer: 'Yes.' }, { label: 'no', answer: 'No.' })
    }
  }
  return [...replies, yourCall]
}

export function isIssueApp(value: unknown): value is IssueApp {
  return issueApps.includes(value as IssueApp)
}

export class IssueError extends Error {}

type GitHubIssue = { number: number; title: string; html_url: string; state: string; closed_at: string | null; labels: ({ name?: string } | string)[]; pull_request?: unknown }
type GitHubComment = { body: string | null }

function describeStatus(status: number, repo: string): string {
  if (status === 401 || status === 403) return 'github rejected the issue token'
  if (status === 404) return `the issue token cannot reach ${repo}`
  return `github returned ${status}`
}

export interface IssueStore {
  file(app: IssueApp, title: string, body: string): Promise<{ number: number; url: string }>
  list(): Promise<TrackedIssue[]>
  question(issue: Pick<TrackedIssue, 'app' | 'number'>): Promise<string>
  answer(issue: Pick<TrackedIssue, 'app' | 'number'>, text: string): Promise<void>
  close(issue: Pick<TrackedIssue, 'app' | 'number'>): Promise<void>
}

export class GitHubIssues implements IssueStore {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly baseUrl = 'https://api.github.com',
  ) {}

  async file(app: IssueApp, title: string, body: string): Promise<{ number: number; url: string }> {
    const cleanTitle = title.trim().replace(/\s+/g, ' ').slice(0, issueTitleLimit)
    if (!cleanTitle) throw new IssueError('title is required')
    const issue = await this.request<GitHubIssue>(app, 'POST', '/issues', { title: cleanTitle, body: body.trim().slice(0, issueBodyLimit) || '(no description)', labels: [appLabel, fixLabel] })
    // Locked, only this account can comment, and the thread is what the fixer hands its model. A lock that fails
    // is not a failed report: the fixer drops every comment that is not this account's in any case.
    await this.request(app, 'PUT', `/issues/${issue.number}/lock`, { lock_reason: 'off-topic' }).catch(() => undefined)
    return { number: issue.number, url: issue.html_url }
  }

  async list(): Promise<TrackedIssue[]> {
    const perApp = await Promise.allSettled(issueApps.map(async (app) => {
      const issues = await this.request<GitHubIssue[]>(app, 'GET', `/issues?labels=${appLabel}&state=all&per_page=50&sort=created&direction=desc`)
      // The list endpoint mixes pull requests in with issues.
      return issues.filter((issue) => !issue.pull_request).map((issue): TrackedIssue => ({
        app,
        number: issue.number,
        title: issue.title,
        url: issue.html_url,
        state: issue.state === 'closed' ? 'closed' : 'open',
        labels: issue.labels.map((label) => typeof label === 'string' ? label : label.name ?? ''),
        closedAt: issue.closed_at ?? '',
      }))
    }))
    // A token not yet given one of the repos still lists the others; only when none can be read is the list an error.
    const read = perApp.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
    if (read.length === 0) {
      const failed = perApp.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      throw failed?.reason ?? new IssueError('github returned nothing')
    }
    return read.flat()
  }

  /** What the fixer asked: the newest comment, without the bold line it leads with for anyone reading on GitHub. */
  async question({ app, number }: Pick<TrackedIssue, 'app' | 'number'>): Promise<string> {
    const comments = await this.request<GitHubComment[]>(app, 'GET', `/issues/${number}/comments?per_page=100`)
    return (comments[comments.length - 1]?.body ?? '').replace(/^\s*\*\*.*\*\*\s*\n+/, '').trim()
  }

  /** The answer goes on the thread and the issue goes back to the fixer, which reads the whole thread on its next pass. */
  async answer({ app, number }: Pick<TrackedIssue, 'app' | 'number'>, text: string): Promise<void> {
    const answer = text.trim()
    if (!answer) throw new IssueError('write an answer first')
    await this.request(app, 'POST', `/issues/${number}/comments`, { body: `**Answer from the app:**\n\n${answer.slice(0, issueBodyLimit)}` })
    await this.request(app, 'DELETE', `/issues/${number}/labels/${asksLabel}`).catch(() => undefined)
    await this.request(app, 'POST', `/issues/${number}/labels`, { labels: [fixLabel] })
  }

  async close({ app, number }: Pick<TrackedIssue, 'app' | 'number'>): Promise<void> {
    await this.request(app, 'PATCH', `/issues/${number}`, { state: 'closed', state_reason: 'not_planned' })
  }

  private async request<T>(app: IssueApp, method: string, path: string, body?: unknown): Promise<T> {
    const repo = issueRepos[app]
    const response = await this.fetcher(`${this.baseUrl}/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) throw new IssueError(describeStatus(response.status, repo))
    return (response.status === 204 ? undefined : await response.json()) as T
  }
}
