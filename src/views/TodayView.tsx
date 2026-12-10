import { useState } from 'react'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import type { InboxCounts } from '../data/mailGraphProvider'
import { timeRange } from '../domain/calendar'
import { isDoneToday } from '../domain/personalNow'
import { localMoment, remindHint, remindLabel, remindedBy, upcoming } from '../domain/remind'
import type { buildNowPlan } from '../domain/personalNow'
import { completedParts, dueParts, partHere, partPlace, partWindow, type CareEdit } from '../domain/habits'
import { placeOptions, priorityLabels, type TaskGuess } from '../domain/taskGuess'
import { storeOptions } from '../domain/shopping'
import type { Domain, Energy, Habit, HabitEntry, HabitPart, Place, Project, Task, TimeWindow } from '../domain/types'
import { stepTask, stepTaskId, type ProjectSession } from '../domain/projectSteps'
import { retriageLabel, splitOverdue } from '../domain/overdue'
import { duration, weekday } from '../format'
import { Card, Chips, Done, Field, Menu, Segmented, Sheet, TaskRow, Toggle } from '../ui'
import { ExtraTimeCard, type ProjectChoice } from './ExtraTime'
import { elsewhereHint } from '../domain/whereabouts'
import { GoneCard, WherePicker } from './Whereabouts'

export const energyOptions: { value: Energy; label: string }[] = [
  { value: 'shallow', label: 'light' },
  { value: 'deep', label: 'focused' },
  { value: 'errand', label: 'out' },
]

/** A guess in the words the sort form uses, for the line under a task waiting to be sorted. */
export function guessLine(guess: TaskGuess, domain: Domain, projects: Pick<Project, 'id' | 'title'>[], now = localMoment()): string {
  const personal = domain === 'personal'
  return [
    duration(guess.estimateMin),
    guess.priority !== 3 && priorityLabels[guess.priority],
    personal && !guess.storeType && energyOptions.find((option) => option.value === guess.energy)?.label,
    ...(personal && !guess.storeType ? placeOptions.filter((option) => guess.place?.includes(option.value)).map((option) => option.label) : []),
    personal && guess.storeType && (guess.storeType === 'other' ? 'store' : storeOptions.find((store) => store.value === guess.storeType)?.shortLabel.toLowerCase()),
    projects.find((project) => project.id === guess.projectId)?.title,
    personal && upcoming(guess.remindAt, now) && `remind ${remindLabel(guess.remindAt!, now)}`,
  ].filter(Boolean).join(' · ')
}

export function commitmentHint(task: Task, currentDay: string, place: Place): string | undefined {
  if (isDoneToday(task, currentDay)) return undefined
  if (remindedBy(task, currentDay)) return remindHint(task.remindAt!, currentDay)
  if (task.place?.length && !task.place.includes(place)) return elsewhereHint(task.place)
  if (task.dueDate && task.dueDate < currentDay) return 'overdue'
  if (task.timeWindow === 'morning') return new Date().getHours() >= 17 ? 'missed this morning' : 'this morning'
  if (task.timeWindow === 'evening') return 'this evening'
  return undefined
}

const oftenOptions = [{ value: 1, label: 'every day' }, { value: 2, label: 'every other day' }, { value: 3, label: 'every 3 days' }, { value: 7, label: 'every week' }]
const windowOptions: { value: TimeWindow; label: string }[] = [{ value: 'morning', label: 'morning' }, { value: 'day', label: 'day' }, { value: 'evening', label: 'evening' }, { value: 'anytime', label: 'anytime' }]

function HabitSheet({ habit, part, onSave, onClose }: { habit: Habit; part: HabitPart; onSave: (edit: CareEdit) => void; onClose: () => void }) {
  const [title, setTitle] = useState(part.title)
  const [intervalDays, setIntervalDays] = useState(part.intervalDays)
  const [places, setPlaces] = useState(partPlace(habit, part))
  const [timeWindow, setTimeWindow] = useState(partWindow(habit, part))
  const often = oftenOptions.some((option) => option.value === part.intervalDays) ? oftenOptions : [...oftenOptions, { value: part.intervalDays, label: `every ${part.intervalDays} days` }]
  return <Sheet title={part.title} onClose={onClose}>
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) return
      onSave({ title: title.trim(), intervalDays, place: places, timeWindow })
    }}>
      <Field label="name"><input value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>
      <Field label="how often"><select value={intervalDays} onChange={(event) => setIntervalDays(Number(event.target.value))}>{often.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field>
      <div className="field"><span>where</span><Chips label="where" options={placeOptions} values={places} onToggle={(value) => setPlaces((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])} /></div>
      <div className="field"><span>when</span><Segmented label="when" options={windowOptions} value={timeWindow} onChange={setTimeWindow} /></div>
      <div className="actions"><button className="primary" type="submit" disabled={!title.trim()}>save</button><button className="plain" type="button" onClick={onClose}>cancel</button></div>
    </form>
  </Sheet>
}

/** Personal care: the rows due today that can be done where he is. A row opens to be edited, as a task does. */
export function HabitCard({ date, place, entries, habits, onToggle, onEdit }: { date: string; place?: Place; entries: HabitEntry[]; habits: Habit[]; onToggle: (habitId: string, partId: string) => void; onEdit?: (habitId: string, partId: string, edit: CareEdit) => void }) {
  const [editing, setEditing] = useState<{ habit: Habit; part: HabitPart }>()
  const rows = habits.flatMap((habit) => {
    const completed = new Set(completedParts(entries, habit.id, date))
    return dueParts(habit, date).filter((part) => !place || partHere(habit, part, place)).map((part) => ({ habit, part, done: completed.has(part.id) }))
  })
  if (!rows.length) return null
  return <Card title="personal care" aside={<span className="count">{rows.filter((row) => row.done).length}/{rows.length}</span>}>
    <ul className="rows">{rows.map(({ habit, part, done }) => <li className={`row${done ? ' is-done' : ''}`} key={`${habit.id}:${part.id}`}>
      <Toggle done={done} label={`${done ? 'undo' : 'complete'} ${part.title}`} onToggle={() => onToggle(habit.id, part.id)} />
      {onEdit
        ? <button className="row-main" type="button" onClick={() => setEditing({ habit, part })}><span className="row-title">{part.title}</span></button>
        : <div className="row-main"><span className="row-title">{part.title}</span></div>}
      <span className="row-meta">{partWindow(habit, part)}</span>
    </li>)}</ul>
    {editing && onEdit && <HabitSheet habit={editing.habit} part={editing.part} onClose={() => setEditing(undefined)} onSave={(edit) => { onEdit(editing.habit.id, editing.part.id, edit); setEditing(undefined) }} />}
  </Card>
}

/** What was ticked off today, each with its check to take it back. Not drawn until something is done. */
export function DoneTodayCard({ tasks, onToggle, onOpen }: { tasks: Task[]; onToggle: (id: string) => void; onOpen: (id: string) => void }) {
  if (!tasks.length) return null
  return <Card title="done today" className="done-today" aside={<span className="count is-loud" key={tasks.length}>{tasks.length}</span>}>
    <ul className="rows">{tasks.map((task) => <TaskRow key={task.id} task={task} done hint={undefined} onToggle={() => onToggle(task.id)} onOpen={task.storeType ? undefined : () => onOpen(task.id)} />)}</ul>
  </Card>
}

/** A project pulled into today: the steps picked for it, ticked like any task, and nothing else of the project. */
export function ProjectSessionCard({ session, onToggle, onOpen, onOff }: { session: ProjectSession; onToggle: (id: string) => void; onOpen: () => void; onOff: () => void }) {
  const left = session.open.reduce((sum, step) => sum + step.estimateMin, 0)
  return <Card title={session.project.title} aside={<Menu label={`options for ${session.project.title}`} items={[{ label: 'open project', onSelect: onOpen }, { label: 'not today', onSelect: onOff }]} />}>
    {session.open.length
      ? <><ul className="rows">{session.open.map((step) => <TaskRow key={step.id} task={stepTask(step, session.project)} done={false} onToggle={() => onToggle(stepTaskId(step.id))} onOpen={onOpen} />)}</ul><p className="fit">{duration(left)} left</p></>
      : <Done label="all done" />}
  </Card>
}

/** What the email card says. Nothing when no mail needs me, and then the card is not drawn. */
export function inboxLine(inbox?: InboxCounts): string | undefined {
  if (!inbox?.needsMe) return undefined
  return inbox.needsMe === 1 ? '1 needs me' : `${inbox.needsMe} need me`
}

export function CalendarCard({ events }: { events: CalendarBlock[] }) {
  if (!events.length) return null
  return <Card title="calendar" aside={<span className="count">{events.length}</span>}>
    <ul className="rows">{events.map((event) => <li className="row" key={event.id}>
      {event.webLink
        ? <a className="row-main" href={event.webLink} target="_blank" rel="noreferrer"><span className="row-title">{event.subject}</span><small>{timeRange(event)}</small></a>
        : <div className="row-main"><span className="row-title">{event.subject}</span><small>{timeRange(event)}</small></div>}
    </li>)}</ul>
  </Card>
}

export function TodayView({ domain, currentDay, place, placeOverride, onPlaceOverride, gone, onGone, commitments, weeklyCommitments, habits, habitEntries, onHabitPart, onHabitEdit, plan, pickedMin, energy, onMinutes, onEnergy, weekPaid, floorToday, strategicTodayMin, onFloorNight, onStrategic, untriaged, guesses, projects, onConfirm, onTasks, openCount, openMin, onToggle, onOpen, onRetriage, doneTasks, calendar, inbox, mailAppUrl, sessions = [], projectChoices = [], onAddSteps, onProject, onProjectOff }: {
  /** Opens the retriage step for the overdue tasks that are not starred. */
  onRetriage?: () => void
  /** The projects pulled into today, each with the steps picked for it. */
  sessions?: ProjectSession[]
  /** The projects with steps that could be worked on in the time he has. */
  projectChoices?: ProjectChoice[]
  /** Puts the picked steps of a project on today. */
  onAddSteps?: (projectId: string, stepIds: string[]) => void
  onProject?: (projectId: string) => void
  onProjectOff?: (projectId: string) => void
  domain: Domain
  currentDay: string
  place: Place
  placeOverride?: Place
  onPlaceOverride: (place?: Place) => void
  /** The day he is back, while he is gone. Until then today holds what is due and nothing else to do. */
  gone?: string
  onGone: (backOn: string) => void
  commitments: Task[]
  weeklyCommitments: Task[]
  habits: Habit[]
  habitEntries: HabitEntry[]
  onHabitPart: (habitId: string, partId: string) => void
  /** Saves what he changed about a personal care row. */
  onHabitEdit?: (habitId: string, partId: string, edit: CareEdit) => void
  plan: ReturnType<typeof buildNowPlan>
  pickedMin?: number
  energy: Energy
  onMinutes: (minutes?: number) => void
  onEnergy: (energy: Energy) => void
  weekPaid: boolean
  floorToday: boolean
  strategicTodayMin: number
  onFloorNight: () => void
  onStrategic: (minutes: number) => void
  untriaged: Task[]
  guesses: Record<string, TaskGuess>
  projects: Pick<Project, 'id' | 'title'>[]
  onConfirm: (id: string) => void
  /** Opens the tasks screen, where everything still to do is. */
  onTasks?: () => void
  openCount: number
  openMin: number
  onToggle: (id: string) => void
  onOpen: (id: string) => void
  /** What was ticked off today, for the card at the bottom. */
  doneTasks: Task[]
  calendar: CalendarBlock[]
  inbox?: InboxCounts
  mailAppUrl: string
}) {
  // Two or more overdue tasks wait behind one retriage row. A starred one, or one overdue alone, keeps its own row at the very top.
  const { ownRow, toRetriage, rest } = splitOverdue(commitments, currentDay)
  const listed = ownRow.length + rest.length
  // A task ticked off leaves this list for done today at the bottom; the count still says how far through the day is.
  const open = rest.filter((task) => !isDoneToday(task, currentDay))
  const done = rest.length - open.length
  const mailLine = domain === 'personal' && mailAppUrl ? inboxLine(inbox) : undefined
  const personalHabits = domain === 'personal' ? habits.filter((habit) => habit.domain === 'personal') : []
  const [askingGone, setAskingGone] = useState(false)
  // Today holds only what is due. More comes once he says how long he has: general tasks with the rest of the
  // week beside them, or the steps of one project. Gone keeps the week, since there is no extra time then.
  const [workOn, setWorkOn] = useState<string>()
  const picked = pickedMin !== undefined && pickedMin > 0
  const shownWorkOn = projectChoices.some((choice) => choice.project.id === workOn) ? workOn : undefined
  const showWeek = Boolean(gone) || (picked && !shownWorkOn)

  return <>
    <header className="view-head">
      <h1>today</h1>
      <WherePicker place={place} picked={placeOverride} gone={gone} asking={askingGone} onPick={onPlaceOverride} onAsk={setAskingGone} onGone={onGone} currentDay={currentDay} />
    </header>

    <GoneCard gone={gone} asking={askingGone} currentDay={currentDay} onGone={onGone} onCancel={() => setAskingGone(false)} />

    <Card title="today" aside={listed > 0 && <span className="count" key={done}>{done}/{listed}</span>}>
      {open.length || ownRow.length || toRetriage.length
        ? <ul className="rows">
          {ownRow.map((task) => <TaskRow key={task.id} task={task} done={false} hint={commitmentHint(task, currentDay, place)} onToggle={() => onToggle(task.id)} onOpen={() => onOpen(task.id)} />)}
          {toRetriage.length > 0 && <li className="row retriage-row">
            <button className="row-main" type="button" onClick={onRetriage}><span className="row-title">{retriageLabel(toRetriage.length)}</span></button>
          </li>}
          {open.map((task) => <TaskRow key={task.id} task={task} done={false} hint={commitmentHint(task, currentDay, place)} onToggle={() => onToggle(task.id)} onOpen={() => onOpen(task.id)} />)}
        </ul>
        : listed ? <Done label="all done today" /> : <Done label="nothing due today" />}
    </Card>

    {sessions.map((session) => <ProjectSessionCard key={session.project.id} session={session} onToggle={onToggle} onOpen={() => onProject?.(session.project.id)} onOff={() => onProjectOff?.(session.project.id)} />)}

    <CalendarCard events={calendar} />

    <HabitCard date={currentDay} place={place} entries={habitEntries} habits={personalHabits} onToggle={onHabitPart} onEdit={onHabitEdit} />

    {!gone && <ExtraTimeCard plan={plan} pickedMin={pickedMin} energy={energy} energyOptions={energyOptions} onMinutes={onMinutes} onEnergy={onEnergy} weekPaid={weekPaid} floorToday={floorToday} strategicTodayMin={strategicTodayMin} onFloorNight={onFloorNight} onStrategic={onStrategic} onToggle={onToggle} onOpen={onOpen}
      projects={projectChoices} workOn={shownWorkOn} onWorkOn={setWorkOn} onAddSteps={onAddSteps} />}

    {showWeek && <Card title="this week" aside={weeklyCommitments.length > 0 && <span className="count">{weeklyCommitments.length}</span>}>
      {weeklyCommitments.length
        ? <ul className="rows">{weeklyCommitments.map((task) => <TaskRow key={task.id} task={task} done={false} hint={task.dueDate ? `due ${weekday(task.dueDate)}` : undefined} onToggle={() => onToggle(task.id)} onOpen={() => onOpen(task.id)} />)}</ul>
        : <Done label="nothing else due this week" />}
    </Card>}

    {mailLine && !gone && <a className="card linkcard" href={mailAppUrl} target="_blank" rel="noreferrer"><span className="row-title">email</span><small>{mailLine}</small></a>}

    {untriaged.length > 0 && !gone && <details className="card sort">
      <summary>{untriaged.length} new to sort</summary>
      <ul className="rows">{untriaged.map((task) => <li className="row" key={task.id}>
        <button className="row-main" type="button" onClick={() => onOpen(task.id)}><span className="row-title">{task.title}</span>{guesses[task.id] && <small>{guessLine(guesses[task.id], domain, projects)}</small>}</button>
        {guesses[task.id] && <button className="link" type="button" aria-label={`confirm ${task.title}`} onClick={() => onConfirm(task.id)}>confirm</button>}
      </li>)}</ul>
    </details>}

    <DoneTodayCard tasks={doneTasks} onToggle={onToggle} onOpen={onOpen} />

    {!gone && <button className="ledger link" type="button" onClick={onTasks}>{openCount} open · {duration(openMin)}</button>}
  </>
}
