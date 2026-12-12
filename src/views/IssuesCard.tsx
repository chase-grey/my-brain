import { useEffect, useState } from 'react'
import { issueAppNames, issueProgress, issuesAsking, quickReplies, shownIssues, waitingLabel, type IssueStore, type TrackedIssue } from '../issues/issues'
import type { IssuesState } from '../issues/useIssues'
import type { AppSettings } from '../settings'
import { Card, Field } from '../ui'

/**
 * The top of settings, drawn only while the fixer has a question waiting on an answer (issue #85). Each question is
 * answered here, and the issue leaves the issues card below while it asks, so it is never shown twice.
 */
export function WaitingIssues({ state, now = new Date() }: { state: IssuesState; now?: Date }) {
  const { store, issues, reload } = state
  const asking = issuesAsking(issues ?? [], now)
  if (!store || asking.length === 0) return null
  return <Card title={waitingLabel(asking.length)} icon="bug">
    <div className="rows">
      {asking.map((issue) => <IssueRow key={`${issue.app}#${issue.number}`} issue={issue} store={store} onChanged={reload} />)}
    </div>
  </Card>
}

/** The issues chat has filed about the apps and where the fixer is with each. One asking a question is at the top of settings instead. */
export function IssuesCard({ settings, onSettings, state }: { settings: AppSettings; onSettings: React.Dispatch<React.SetStateAction<AppSettings>>; state: IssuesState }) {
  const { store, issues, error, reload } = state
  const shown = shownIssues(issues ?? []).filter((issue) => issueProgress(issue) !== 'asks')

  return <Card title="issues" icon="bug">
    <Field label="issue token"><input type="password" autoComplete="off" value={settings.issueToken} onChange={(event) => onSettings((current) => ({ ...current, issueToken: event.target.value }))} /></Field>
    {error && <p className="note is-error" role="alert">{error}</p>}
    {store && shown.length > 0 && <div className="rows">
      {shown.map((issue) => <IssueRow key={`${issue.app}#${issue.number}`} issue={issue} store={store} onChanged={reload} />)}
    </div>}
  </Card>
}

function IssueRow({ issue, store, onChanged }: { issue: TrackedIssue; store: IssueStore; onChanged: () => Promise<void> }) {
  const progress = issueProgress(issue)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  // Working, review and completed move on their own; the rest stay until the fixer gets to them, so they can be let go by hand.
  const canClose = progress === 'open' || progress === 'stalled' || progress === 'asks'

  async function run(change: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await change()
      await onChanged()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'that did not work')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div className="row">
      <a className="row-main" href={issue.url} target="_blank" rel="noreferrer">
        <span className="row-title">{issue.title}</span>
        <span className="row-meta">{issueAppNames[issue.app]} #{issue.number} · {progress}</span>
      </a>
      {canClose && <button className="link" type="button" disabled={busy} onClick={() => void run(() => store.close(issue))}>close</button>}
    </div>
    {progress === 'asks' && <IssueQuestion issue={issue} store={store} busy={busy} onAnswer={(text) => run(() => store.answer(issue, text))} />}
    {error && <p className="note is-error" role="alert">{error}</p>}
  </>
}

function IssueQuestion({ issue, store, busy, onAnswer }: { issue: TrackedIssue; store: IssueStore; busy: boolean; onAnswer: (text: string) => Promise<void> }) {
  const [question, setQuestion] = useState<string>()
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    let stopped = false
    store.question(issue).then((text) => { if (!stopped) setQuestion(text) }).catch(() => { if (!stopped) setQuestion('') })
    return () => { stopped = true }
  }, [store, issue.app, issue.number])

  return <QuestionForm question={question} answer={answer} onAnswerText={setAnswer} busy={busy} onAnswer={onAnswer} />
}

/** The fixer's question, an answer a tap away for each choice it gave, and a box for anything else. Either sends the issue back to the fixer. */
export function QuestionForm({ question, answer, onAnswerText, busy, onAnswer }: { question?: string; answer: string; onAnswerText: (text: string) => void; busy: boolean; onAnswer: (text: string) => Promise<void> }) {
  const replies = question === undefined ? [] : quickReplies(question)
  return <form className="stack" onSubmit={(event) => { event.preventDefault(); void onAnswer(answer) }}>
    {question && <p className="issue-question">{question}</p>}
    {replies.length > 0 && <div className="chips issue-replies">
      {replies.map((reply) => <button key={reply.label} type="button" disabled={busy} onClick={() => void onAnswer(reply.answer)}>{reply.label}</button>)}
    </div>}
    <Field label="answer"><textarea value={answer} onChange={(event) => onAnswerText(event.target.value)} /></Field>
    <div className="actions"><button className="primary" disabled={busy || !answer.trim()} type="submit">send</button></div>
  </form>
}
