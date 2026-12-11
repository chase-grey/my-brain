import { useEffect, useMemo, useRef, useState } from 'react'
import { pairedKey, relaySigner } from '../companion/relaySigning'
import { askSessions, deskSessions, groupSessions, keepSessions, keptSessions, readSessions, sessionLine, sessionTime, sessionsDeskMs, sessionsLookMs, sessionsStep, type SessionList, type SessionsAsk, type WorkSession } from '../companion/workSessions'
import { configuredWorkSignIn, workMicrosoftAuth, WorkSignInNeeded } from '../data/workMicrosoftAuth'
import { errorLine, noteDevice } from '../deviceLog'
import { onWorkPc } from '../site'
import { Card, Empty, Sheet } from '../ui'

const connectFirst = 'connect work onedrive in chat'
const clip = (text: string, max = 90) => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line }

/** One session, opened: what was last asked of it and what it last said. */
function SessionSheet({ session, onClose }: { session: WorkSession; onClose: () => void }) {
  const line = sessionLine(session)
  const body = useRef<HTMLDivElement>(null)
  // A sheet opens on the first thing that can be pressed, which here is `close` at the very end. It is read from the top.
  useEffect(() => {
    const frame = requestAnimationFrame(() => { body.current?.closest('dialog')?.scrollTo(0, 0) })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <Sheet title={session.name} onClose={onClose}>
    <div className="stack session" ref={body}>
      {line && <p className="note">{line}</p>}
      {session.asked && <p className="turn user">{session.asked}</p>}
      {session.said ? <div className="turn">{session.said}</div> : <Empty>{session.state === 'working' ? 'working' : 'nothing said yet'}</Empty>}
      <div className="actions"><button className="secondary" type="button" onClick={onClose}>close</button></div>
    </div>
  </Sheet>
}

/** The list as it is drawn, whatever brought it. */
export function SessionsList({ list, waiting, problem, onAgain, now = new Date() }: { list?: SessionList; waiting?: boolean; problem?: string; onAgain?: () => void; now?: Date }) {
  const [opened, setOpened] = useState<string>()
  const groups = useMemo(() => groupSessions(list?.sessions ?? []), [list])
  const open = list?.sessions.find((item) => item.id === opened)
  return <>
    <header className="view-head"><h1>sessions</h1>{list && <span className="count">{sessionTime(list.at, now)}</span>}</header>
    {problem && <div className="actions"><span className="note">{problem}</span>{onAgain && <button className="link" type="button" onClick={onAgain}>ask again</button>}</div>}
    {!problem && waiting && !list && <Empty>waiting for the work pc</Empty>}
    {groups.map((group) => <Card key={group.state} title={group.title} aside={<span className={`count${group.state === 'asking' ? ' is-loud' : ''}`}>{group.sessions.length}</span>}>
      <ul className="rows">{group.sessions.map((item) => <li className="row" key={item.id}>
        <button className="row-main" type="button" onClick={() => setOpened(item.id)}><span className="row-title">{item.name}</span>{(item.headline || item.asked) && <small>{clip(item.headline || item.asked)}</small>}</button>
        <span className="row-meta">{sessionTime(item.at, now)}</span>
      </li>)}</ul>
    </Card>)}
    {list && !list.sessions.length && <Empty>no sessions</Empty>}
    {open && <SessionSheet session={open} onClose={() => setOpened(undefined)} />}
  </>
}

/**
 * The Claude Code sessions open on the work pc (AGENTS.md, "sessions"): asked of the bridge at the desk, and by
 * work onedrive from the phone. Read only.
 */
export function SessionsView() {
  const signIn = useMemo(() => configuredWorkSignIn(), [])
  const [list, setList] = useState<SessionList | undefined>(() => keptSessions())
  const [waiting, setWaiting] = useState(false)
  const [problem, setProblem] = useState<{ text: string; again: boolean }>()
  const [round, setRound] = useState(0)

  // At the desk the bridge is asked, and asked again while the screen is open.
  useEffect(() => {
    if (signIn) return
    let cancelled = false
    let busy = false
    const look = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const next = await deskSessions()
        if (cancelled) return
        setList(next)
        keepSessions(next)
        setProblem(undefined)
      } catch (error) {
        if (cancelled) return
        const unreachable = error instanceof TypeError
        setProblem({ text: unreachable ? onWorkPc() ? 'start the work bridge with npm run bridge' : 'only on the work pc' : error instanceof Error ? error.message.toLowerCase() : "couldn't list the sessions", again: false })
      } finally {
        busy = false
      }
    }
    void look()
    const timer = window.setInterval(() => { void look() }, sessionsDeskMs)
    const seen = () => { void look() }
    document.addEventListener('visibilitychange', seen)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [signIn])

  // Away from it the phone leaves a signed ask on work onedrive and looks for the pc's answer. An ask the pc does
  // not answer is not followed by another until he says so, or comes back to the app.
  useEffect(() => {
    if (!signIn) return
    const auth = workMicrosoftAuth(signIn)
    if (!auth.connected() || !pairedKey()) return setProblem({ text: connectFirst, again: false })
    const files = auth.files()
    const state: { ask?: SessionsAsk; listAt?: string; gaveUp?: boolean } = { listAt: round ? undefined : keptSessions()?.at }
    let cancelled = false
    let busy = false
    setProblem(undefined)
    const stop = (text: string, again = true) => {
      state.ask = undefined
      state.gaveUp = true
      setWaiting(false)
      setProblem({ text, again })
    }
    const tick = async () => {
      if (busy || cancelled || document.hidden) return
      busy = true
      try {
        const step = sessionsStep(state)
        if (step === 'ask') {
          state.ask = await askSessions(files, relaySigner())
          if (!cancelled) setWaiting(true)
          noteDevice('sessions', 'asked')
        } else if (step === 'give-up') {
          noteDevice('sessions', 'no answer', undefined, true)
          if (!cancelled) stop('the work pc is not answering')
        } else if (step === 'look' && state.ask) {
          const answer = await readSessions(files, state.ask)
          if (!answer || cancelled) return
          if ('list' in answer) {
            state.ask = undefined
            state.listAt = new Date().toISOString()
            setWaiting(false)
            setList(answer.list)
            keepSessions(answer.list)
            noteDevice('sessions', 'listed', { count: answer.list.sessions.length })
          } else {
            noteDevice('sessions', answer.unpaired ? 'not paired' : 'refused', undefined, true)
            stop(answer.unpaired ? connectFirst : answer.problem.toLowerCase(), !answer.unpaired)
          }
        }
      } catch (error) {
        noteDevice('sessions', 'failed', { kind: errorLine(error) }, true)
        if (!cancelled) stop(error instanceof WorkSignInNeeded ? connectFirst : "couldn't reach work onedrive", !(error instanceof WorkSignInNeeded))
      } finally {
        busy = false
      }
    }
    void tick()
    const timer = window.setInterval(() => { void tick() }, sessionsLookMs)
    // Coming back to the app is asking again.
    const seen = () => { if (!document.hidden && state.gaveUp) setRound((value) => value + 1) }
    document.addEventListener('visibilitychange', seen)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [signIn, round])

  return <SessionsList list={list} waiting={waiting} problem={problem?.text} onAgain={problem?.again ? () => setRound((value) => value + 1) : undefined} />
}
