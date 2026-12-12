import { useEffect, useMemo, useRef, useState } from 'react'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import type { VaultStore } from '../companion/githubVault'
import type { GuessModel } from '../companion/taskGuesses'
import { areaReadings, isConnectionPart } from '../domain/areas'
import { bodyReading, TRACKER_GOALS_LINK } from '../domain/bodyTracker'
import { timeRange } from '../domain/calendar'
import { goalProgress } from '../domain/goals'
import { buildLifeRing, openSlices, RING_DOMAINS, sliceName, type RingArc } from '../domain/lifeRing'
import type { RatedSlice } from '../domain/sliceRating'
import { moneyReading } from '../domain/money'
import { buildWeekReceipt } from '../domain/receipt'
import { restReading } from '../domain/rest'
import type { MoneyRead } from '../companion/moneyRead'
import type { Domain, Goal, LifeDomain, Task } from '../domain/types'
import { doneThisWeek, loadSliceWeek, nextSliceWeek, saveSliceWeek, sliceChanges, type DoneGroup, type SliceChange } from '../domain/doneThisWeek'
import { localDay } from '../domain/doneToday'
import { hours, shortDate, today, weekday } from '../format'
import { useJournalDays } from '../journal/days'
import { deviceTripLogs } from '../trips/tripProgress'
import { withRestCheckIn, type ProductState } from '../productState'
import { reviewKinds, type ReviewKind } from '../review/period'
import { Icon } from '../navIcons'
import { Card, Empty, Field, Menu, Sheet } from '../ui'
import { AreaDetail, AreaLogSheet, SawSomeoneSheet } from './AreaSlices'
import { NoteFindsSheet } from './NoteFinds'
import { LifeWheel } from './LifeWheel'
import { SliceColorSheet } from './SliceColor'
import { useSliceHue } from './sliceHue'
import { hasPhoneRest, MoneyDetail, MoneySheet, RestDetail } from './MoneyRest'
import { SliceJournal } from './SliceJournal'
import { SliceHead } from './SliceRating'
import { GoalDashboards } from '../goals/GoalDashboard'

type LogKind = 'connection' | 'did' | 'money' | 'rest' | 'notes'

function sliceFromHash(): RatedSlice | undefined {
  if (typeof location === 'undefined') return undefined
  const [name, slice] = location.hash.replace(/^#/, '').split('/')
  return name === 'progress' && (RING_DOMAINS.includes(slice as LifeDomain) || isConnectionPart(slice)) ? slice as RatedSlice : undefined
}

function weekElapsed(): number {
  const now = new Date()
  const monday = (now.getDay() + 6) % 7
  return (monday + now.getHours() / 24) / 7
}

export function Bar({ fraction, marker, loud }: { fraction: number; marker?: number; loud?: boolean }) {
  return <div className={`bar${loud ? ' is-loud' : ''}`} aria-hidden="true">
    <div style={{ width: `${Math.min(100, Math.max(0, fraction * 100))}%` }} />
    {marker !== undefined && <i style={{ left: `${Math.min(100, Math.max(0, marker * 100))}%` }} />}
  </div>
}

function GoalRow({ goal, product, currentDay, held, onOpen }: { goal: Goal; product: ProductState; currentDay: string; held?: CalendarBlock; onOpen: () => void }) {
  const progress = goalProgress(goal, product.projects, product.activities, currentDay)
  if (progress.shape === 'block') {
    const text = progress.state === 'unscheduled' ? 'pick a date'
      : progress.state === 'missed' ? `missed ${shortDate(progress.scheduledOn!)}`
      : progress.state === 'met' ? 'done'
      : held ? `${shortDate(progress.scheduledOn!)} · ${timeRange(held)}`
      : goal.calendarEventId ? `${shortDate(progress.scheduledOn!)} · held`
      : shortDate(progress.scheduledOn!)
    return <li className={`goal${progress.loud ? ' is-loud' : ''}`}><button type="button" onClick={onOpen}><span className="row-title">{goal.title}</span><small>{text}</small></button></li>
  }
  const committed = progress.hoursCommitted
  const text = progress.state === 'no target'
    ? `${progress.hoursDone}h · no target`
    : `${progress.hoursDone}h of ${committed}h · ${progress.state}${goal.targetDate ? ` · by ${shortDate(goal.targetDate)}` : ''}`
  return <li className={`goal${progress.state === 'behind' ? ' is-loud' : ''}`}>
    <button type="button" onClick={onOpen}><span className="row-title">{goal.title}</span><small>{text}</small></button>
    {committed ? <Bar fraction={progress.hoursDone / committed} marker={progress.elapsed} loud={progress.state === 'behind'} /> : null}
  </li>
}

export function ProgressView({ domain, product, tasks, currentDay, heldEvents, onProduct, onGoals, onReview, readMoney, journalVault, onOpenNote, onNewEntry, findsModel, onStoreItems, onProject }: {
  /** Puts what the notes list to buy on the stores screen. */
  onStoreItems?: (items: Task[]) => void
  /** Who reads the notes for `look through my notes`; left out when ai is off, and then it is not offered. */
  findsModel?: () => Promise<GuessModel | undefined>
  /** Opens a project's steps. */
  onProject?: (id: string) => void
  domain: Domain
  product: ProductState
  /** For what is left on each project in the projects slice. */
  tasks?: Task[]
  currentDay: string
  heldEvents: Record<string, CalendarBlock>
  onProduct: React.Dispatch<React.SetStateAction<ProductState>>
  onGoals: () => void
  onReview?: (kind: ReviewKind) => void
  /** Reads money screenshots with the person's own key; left out when the chat has none. */
  readMoney?: (files: File[]) => Promise<MoneyRead>
  /** Where the journal is kept. The mind slice counts its days by name; a slice reads and adds the entries tagged with it. */
  journalVault?: Pick<VaultStore, 'listNotes'> & Partial<VaultStore>
  /** Opens a journal day in notes, from a slice's entries. */
  onOpenNote?: (path: string) => void
  /** Opens a new journal entry in notes, tagged with this slice. */
  onNewEntry?: (slice: RatedSlice) => void
}) {
  const journalDays = useJournalDays(domain === 'personal' ? journalVault : undefined)
  // Trips that have begun count in mind, and in connection when they were with people (issue #84).
  const tripLogs = useMemo(() => domain === 'personal' ? deviceTripLogs(currentDay) : [], [domain, currentDay])
  const notesVault = domain === 'personal' && journalVault?.readNote && journalVault.writeNote && journalVault.appendNote && journalVault.deleteNote ? journalVault as VaultStore : undefined
  const [log, setLog] = useState<LogKind>()
  const [slice, setSlice] = useState<RatedSlice | undefined>(sliceFromHash)
  // How many steps into the wheel this screen has put on the history: a slice, or connection and then one of its three.
  const pushed = useRef(0)
  useEffect(() => {
    const onPop = () => { pushed.current = Math.max(0, pushed.current - 1); setSlice(sliceFromHash()) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openSlice(next: RatedSlice): void {
    const deeper = slice === 'connection' && isConnectionPart(next)
    setSlice(next)
    if (pushed.current && !deeper) history.replaceState(null, '', `#progress/${next}`)
    else { history.pushState(null, '', `#progress/${next}`); pushed.current += 1 }
  }

  function closeSlice(): void {
    if (pushed.current) { history.back(); return }
    const up = slice && isConnectionPart(slice) ? 'connection' : undefined
    setSlice(up)
    history.replaceState(null, '', up ? `#progress/${up}` : '#progress')
  }

  const goals = product.goals.filter((goal) => goal.domain === domain && goal.status === 'active')
  const commitment = [...product.commitments].reverse().find((item) => item.domain === domain)
  const receipt = commitment ? buildWeekReceipt(commitment, product.activities.filter((item) => item.domain === domain), product.dayOverrides) : undefined
  const waiting = product.delegations.filter((item) => item.domain === domain && item.status !== 'delivered')
  const ring = domain === 'personal' ? buildLifeRing(product.ringEvidence, product.ringCommitments, currentDay, product.ringOff, product.bodyTracker && bodyReading(product.bodyTracker, currentDay), { money: moneyReading(product.moneyGoals, product.moneySnapshots, currentDay), rest: restReading(product.restDays, product.restGoals, currentDay), areas: areaReadings(product, currentDay, { projects: product.projects, projectSteps: product.projectSteps, projectGoals: product.projectGoals, activities: product.activities, journalDays, logs: tripLogs, goals: product.goals }), ratings: product.sliceRatings }) : []
  // Connection is one slice on the wheel until it is tapped; then its three show, and each opens on its own.
  const split = domain === 'personal' ? ring.find((arc) => arc.parts && arc.domain === slice) : undefined
  const open = domain === 'personal' && !split ? openSlices(ring).find((arc) => sliceName(arc) === slice) : undefined
  const openName = open && sliceName(open)
  const inside = open ?? split
  const insideName = inside && sliceName(inside)
  const hueOf = useSliceHue()
  const [coloring, setColoring] = useState(false)

  // What was ticked off this week by group, and how each slice has moved since the week began (issue #87).
  const done = doneThisWeek(tasks ?? [], product.activities, product.projects, product.projectSteps, currentDay, domain)
  const [doneOpen, setDoneOpen] = useState<string>()
  const doneGroup = done.find((group) => group.label === doneOpen)
  const fills = Object.fromEntries(ring.flatMap((arc) => arc.fill === undefined ? [] : [[arc.domain, Math.round(arc.fill * 100)]])) as Record<string, number>
  const [sliceWeek, setSliceWeek] = useState(loadSliceWeek)
  const week = domain === 'personal' ? nextSliceWeek(sliceWeek, currentDay, fills) : undefined
  useEffect(() => {
    if (!week || week === sliceWeek) return
    saveSliceWeek(week)
    setSliceWeek(week)
  }, [week, sliceWeek])
  const changes = week ? sliceChanges(week, fills, ring.map((arc) => arc.domain)) : []

  return <>
    <header className={`view-head${domain === 'personal' ? ' wheel-head' : ''}${inside ? ' is-open' : ''}${split ? ' is-split' : ''}`} style={insideName ? { '--hue': hueOf(insideName) } as React.CSSProperties : undefined}>
      {inside
        ? <button className="icon-button" type="button" aria-label="back to the wheel" onClick={closeSlice}><Icon name="back" /></button>
        : <h1>progress</h1>}
      {domain === 'personal' && <LifeWheel arcs={ring} selected={openName ?? split?.domain} compact={!!open} onSelect={openSlice} />}
      {inside && <h1 className="slice-title">{openName ?? split!.domain}</h1>}
      {(domain === 'personal' || onReview) && <Menu items={[
        ...(insideName ? [{ label: 'change color', onSelect: () => setColoring(true) }] : []),
        ...(domain === 'personal' ? [
          { label: 'saw someone', onSelect: () => setLog('connection') },
          { label: 'did something', onSelect: () => setLog('did') },
          { label: 'money numbers', onSelect: () => setLog('money') },
          { label: 'rest check-in', onSelect: () => setLog('rest') },
          ...(findsModel && journalVault?.readNote ? [{ label: 'look through my notes', onSelect: () => setLog('notes') }] : []),
        ] : []),
        ...(onReview ? reviewKinds.map((kind) => ({ label: `${kind} in review`, onSelect: () => onReview(kind) })) : []),
      ]} />}
    </header>

    {open && <SliceHead key={`rating-${openName}`} arc={open} today={currentDay} onProduct={onProduct} />}
    {open?.domain === 'money' && <MoneyDetail arc={open} product={product} day={currentDay} onProduct={onProduct} readMoney={readMoney} />}
    {open?.domain === 'rest' && hasPhoneRest(product) && <RestDetail arc={open} product={product} day={currentDay} onProduct={onProduct} onCheckIn={() => setLog('rest')} />}
    {open?.area && <AreaDetail key={openName} arc={open} product={product} tasks={tasks} today={currentDay} journalDays={journalDays} onProduct={onProduct} onGoals={onGoals} onProject={onProject} />}
    {open && !open.money && !open.rest && !open.area && <SliceDetail key={open.domain} arc={open} onGoals={onGoals} />}
    {open && openName && !isConnectionPart(openName) && <GoalDashboards area={open.domain} product={product} today={currentDay} onProduct={onProduct} />}
    {split && <Card className="slice-detail">
      <ul className="goals" style={{ '--hue': hueOf(split.domain) } as React.CSSProperties}>{split.parts!.map((part) => <li className={`goal${part.focus ? ' is-loud' : ''}`} key={part.part} style={{ '--hue': hueOf(part.part!) } as React.CSSProperties}>
        <button type="button" onClick={() => openSlice(part.part!)}><span className="row-title">{part.part}</span><small>{part.fill === undefined ? '' : `${Math.round(part.fill * 100)}%`}{part.stale ? `${part.fill === undefined ? '' : ' · '}check-in due` : ''}</small></button>
        <Bar fraction={part.fill ?? 0} loud={part.focus} />
      </li>)}</ul>
    </Card>}
    {open && openName && notesVault && <SliceJournal key={`journal-${openName}`} slice={openName} vault={notesVault} onOpen={onOpenNote} onNew={onNewEntry} />}

    {!inside && <Card title="this week" aside={receipt && <span className="count">{receipt.paid ? 'paid' : `${hours(receipt.remainingMin)} left`}</span>}>
      {receipt
        ? <><Bar fraction={receipt.plannedMin ? receipt.clearedMin / receipt.plannedMin : 0} marker={weekElapsed()} /><p className="fit">{hours(receipt.clearedMin)} of {hours(receipt.plannedMin)} cleared</p></>
        : <Empty>no weekly target · <button className="link" type="button" onClick={onGoals}>set one</button></Empty>}
      <WeekDone groups={done} onOpen={setDoneOpen} />
      {changes.length > 0 && <ul className="slice-facts week-slices">
        <li className="week-head"><span>since monday</span></li>
        {changes.map((change) => <li key={change.slice}><span>{change.slice}</span><small>{changeLine(change)}</small></li>)}
      </ul>}
    </Card>}
    {doneGroup && <DoneSheet group={doneGroup} onClose={() => setDoneOpen(undefined)} />}

    {!inside && <Card title="goals">
      {goals.length
        ? <ul className="goals">{goals.map((goal) => <GoalRow key={goal.id} goal={goal} product={product} currentDay={currentDay} held={heldEvents[goal.id]} onOpen={onGoals} />)}</ul>
        : <Empty>no goals yet · <button className="link" type="button" onClick={onGoals}>add one</button></Empty>}
    </Card>}

    {!inside && waiting.length > 0 && <Card title="waiting" aside={<span className="count">{waiting.length}</span>}>
      <ul className="rows">{waiting.map((item) => <li className="row" key={item.id}><div className="row-main"><span className="row-title">{item.title}</span>{item.assignee && <small>{item.assignee}</small>}</div><button className="link" type="button" onClick={() => onProduct((current) => ({ ...current, delegations: current.delegations.map((entry) => entry.id === item.id ? { ...entry, status: 'delivered' } : entry) }))}>delivered</button></li>)}</ul>
    </Card>}

    {coloring && insideName && <SliceColorSheet slice={insideName} onClose={() => setColoring(false)} />}
    {log === 'money' &&<MoneySheet day={currentDay} onClose={() => setLog(undefined)} onProduct={onProduct} />}
    {log === 'connection' && <SawSomeoneSheet product={product} today={currentDay} onClose={() => setLog(undefined)} onProduct={onProduct} />}
    {log === 'did' && <AreaLogSheet product={product} today={currentDay} journalDays={journalDays} onClose={() => setLog(undefined)} onProduct={onProduct} />}
    {log === 'rest' && <RestSheet onClose={() => setLog(undefined)} onProduct={onProduct} />}
    {log === 'notes' && findsModel && journalVault?.readNote && <NoteFindsSheet product={product} tasks={tasks ?? []} onItems={(items) => onStoreItems?.(items)} today={currentDay} vault={{ listNotes: () => journalVault.listNotes(), readNote: (path) => journalVault.readNote!(path) }} model={findsModel} onProduct={onProduct} onClose={() => setLog(undefined)} />}
  </>
}

/** A slice's percent when the week began and now, and the change when there is one. */
export function changeLine({ from, to }: SliceChange): string {
  const moved = to - from
  return `${from}% → ${to}%${moved ? ` · ${moved > 0 ? '+' : '−'}${Math.abs(moved)}` : ''}`
}

function WeekDone({ groups, onOpen }: { groups: DoneGroup[]; onOpen: (label: string) => void }) {
  const total = groups.reduce((sum, group) => sum + group.items.length, 0)
  return <ul className="slice-facts week-done">
    <li className="week-head"><span>done</span><small>{total}</small></li>
    {groups.map((group) => <li key={group.label}><button className="slice-fact-button" type="button" onClick={() => onOpen(group.label)}><span>{group.label}</span><small>{group.items.length}</small></button></li>)}
  </ul>
}

/** Everything in one group ticked off this week, newest first, with the day each was done. */
export function DoneSheet({ group, onClose }: { group: DoneGroup; onClose: () => void }) {
  return <Sheet title={group.label} onClose={onClose}>
    <ul className="rows">{group.items.map((item) => <li className="row" key={item.id}>
      <div className="row-main"><span className="row-title">{item.title}</span></div>
      <span className="row-meta">{weekday(item.at.length > 10 ? localDay(item.at) : item.at)}</span>
    </li>)}</ul>
    <div className="actions"><button className="plain" type="button" onClick={onClose}>close</button></div>
  </Sheet>
}

function stateLabel(state: RingArc['state']): string {
  return state === 'early-signal' ? 'early signal' : state
}

const goalState = { met: 'met', onPace: 'on pace', behind: 'behind' } as const

/** What a part takes off the slice, or nothing when it takes nothing. */
const cost = (share: number) => share > 0 ? ` · −${Math.max(1, Math.round(share * 100))}%` : ''

function TrackerDetail({ arc }: { arc: RingArc }) {
  const body = arc.tracker!
  const [listed, setListed] = useState(false)
  const weeks = `${body.weeksMissed} of ${body.weeksJudged}${cost(body.weeksCost)}`
  const goals = `${body.goalsBehind} of ${body.goalsCounted}${cost(body.goalsCost)}`
  return <Card className="slice-detail" title="last 8 weeks">
    <ul className="slice-facts">
      {body.streak
        ? <li><span>streak</span><small>{body.streak} {body.streak === 1 ? 'week' : 'weeks'}</small></li>
        : <li><span>weeks kept</span><small>{body.weeksJudged - body.weeksMissed} of {body.weeksJudged}</small></li>}
      <li><span>weeks missed</span><small>{weeks}</small></li>
      {body.goalsCounted > 0 && <li>{body.goals.length
        ? <button className="slice-fact-button" type="button" aria-expanded={listed} onClick={() => setListed(!listed)}><span>goals behind</span><small>{goals}</small></button>
        : <><span>goals behind</span><small>{goals}</small></>}</li>}
      {listed && body.goals.map((goal) => <li className="slice-goal" key={goal.title}><span>{goal.title}</span><small className={goal.state === 'behind' ? 'is-loud' : ''}>{goalState[goal.state]}</small></li>)}
      <li><a className="link" href={TRACKER_GOALS_LINK}>open workout tracker</a></li>
    </ul>
  </Card>
}

function SliceDetail({ arc, onGoals }: { arc: RingArc; onGoals: () => void }) {
  if (arc.tracker) return <TrackerDetail arc={arc} />
  const drift = arc.drift === undefined ? undefined : Math.round(arc.drift * 100)
  return <Card className="slice-detail" title="last 28 days">
    {(arc.rated ? arc.measured : arc.fill) === undefined
      ? <Empty>{arc.state === 'dormant' ? <>no 28-day target · <button className="link" type="button" onClick={onGoals}>set one</button></> : 'nothing logged yet'}</Empty>
      : <>
        <ul className="slice-facts">
          <li><span>of target</span><small>{Math.round((arc.rated ? arc.measured! : arc.fill!) * 100)}%</small></li>
          <li><span>signal</span><small>{stateLabel(arc.state)}</small></li>
          {drift !== undefined && <li><span>vs usual</span><small className={arc.focus ? 'is-loud' : ''}>{drift > 0 ? '+' : ''}{drift}%{arc.focus ? ' · drifting' : ''}</small></li>}
        </ul>
      </>}
  </Card>
}

function RestSheet({ onClose, onProduct }: { onClose: () => void; onProduct: React.Dispatch<React.SetStateAction<ProductState>> }) {
  const [rating, setRating] = useState(5)
  return <Sheet title="rest check-in" onClose={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); onProduct((current) => withRestCheckIn(current, rating, today())); onClose() }}>
      <Field label={`rested enough this month · ${rating} of 10`}><input min="1" max="10" type="range" value={rating} onChange={(event) => setRating(Number(event.target.value))} /></Field>
      <div className="actions"><button className="primary" type="submit">save</button><button className="plain" type="button" onClick={onClose}>cancel</button></div>
    </form>
  </Sheet>
}
