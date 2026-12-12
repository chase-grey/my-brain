import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import app from '../App.tsx?raw'
import { defaultSettings } from '../settings'
import type { IssueStore, TrackedIssue } from '../issues/issues'
import type { IssuesState } from '../issues/useIssues'
import { IssuesCard, QuestionForm, WaitingIssues } from './IssuesCard'

const render = (question?: string) => renderToStaticMarkup(<QuestionForm question={question} answer="" onAnswerText={() => {}} busy={false} onAnswer={async () => {}} />)

it('shows the fixer\'s question with a button for each choice, your call, and a box for anything else', () => {
  const html = render('Where should the card go?\n\n- on today\n- on tasks')
  expect(html).toContain('Where should the card go?')
  const buttons = [...html.matchAll(/<button type="button"[^>]*>([^<]+)<\/button>/g)].map((match) => match[1])
  expect(buttons).toEqual(['on today', 'on tasks', 'your call'])
  expect(html).toContain('<textarea')
  expect(html).toContain('>send</button>')
})

it('offers no quick reply before the question has been read', () => {
  expect(render()).not.toContain('issue-replies')
})

const store: IssueStore = {
  file: async () => ({ number: 1, url: '' }),
  list: async () => [],
  question: async () => '',
  answer: async () => {},
  close: async () => {},
}
const issue = (number: number, labels: string[]): TrackedIssue => ({ app: 'my-brain', number, title: `Issue ${number}`, url: `https://example.test/${number}`, state: 'open', labels, closedAt: '' })
const state = (issues: TrackedIssue[]): IssuesState => ({ store, issues, reload: async () => {} })

it('shows issues waiting at the top of settings only when one has a question for him', () => {
  // A fix in review or one being worked on asks nothing of him, so nothing is drawn.
  expect(renderToStaticMarkup(<WaitingIssues state={state([issue(1, ['autofix-review']), issue(2, ['autofix-running'])])} />)).toBe('')
  expect(renderToStaticMarkup(<WaitingIssues state={state([])} />)).toBe('')
  expect(renderToStaticMarkup(<WaitingIssues state={{ issues: [issue(3, ['needs-input'])], reload: async () => {} }} />)).toBe('')

  const one = renderToStaticMarkup(<WaitingIssues state={state([issue(3, ['needs-input']), issue(4, ['autofix-review'])])} />)
  expect(one).toContain('issue waiting')
  expect(one).toContain('Issue 3')
  expect(one).not.toContain('Issue 4')
  expect(one).toContain('<textarea')

  const two = renderToStaticMarkup(<WaitingIssues state={state([issue(3, ['needs-input']), issue(5, ['needs-input'])])} />)
  expect(two).toContain('2 issues waiting')
})

it('leaves an asking issue off the issues card, since it is at the top', () => {
  const html = renderToStaticMarkup(<IssuesCard settings={defaultSettings} onSettings={() => {}} state={state([issue(3, ['needs-input']), issue(4, ['autofix-review'])])} />)
  expect(html).not.toContain('Issue 3')
  expect(html).toContain('Issue 4')
})

it('has no issues waiting line under …', () => {
  expect(app).not.toContain('issues waiting')
  expect(app).not.toContain('issue waiting')
  expect(app).not.toContain('useIssuesWaiting')
})
