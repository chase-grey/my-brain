import { useState } from 'react'
import { hourChoices, lengthOf, lengthParts, minuteChoices, quickLengths } from '../domain/calendar'
import type { buildNowPlan } from '../domain/personalNow'
import { fitSteps, type ProjectStep } from '../domain/projectSteps'
import type { Energy, Project } from '../domain/types'
import { duration } from '../format'
import { Card, Empty, Field, Menu, Segmented, TaskRow } from '../ui'

/** A project that can be worked on: its steps still open and not on today yet, in its order. */
export type ProjectChoice = { project: Pick<Project, 'id' | 'title'>; steps: ProjectStep[] }

/**
 * Extra time is asked for, never offered: the card is not drawn until he says he has some,
 * and no task is suggested until he says how much: 30 minutes, 1 hour or 2 hours on one tap, or any
 * other length as hours and minutes. Either way it is one whole number of minutes, which is what everything after goes by. Then he works on general tasks, the highest
 * priority ones that fit, or on one project, whose steps that fit are offered in its order.
 */
export function ExtraTimeCard({ plan, pickedMin, energy, energyOptions, onMinutes, onEnergy, weekPaid, floorToday, strategicTodayMin, onFloorNight, onStrategic, onToggle, onOpen, startAsked = false, projects = [], workOn, onWorkOn, onAddSteps }: {
  plan: ReturnType<typeof buildNowPlan>
  /** The length he picked, while it stands. */
  pickedMin?: number
  energy: Energy
  energyOptions: { value: Energy; label: string }[]
  onMinutes: (minutes?: number) => void
  onEnergy: (energy: Energy) => void
  weekPaid: boolean
  floorToday: boolean
  strategicTodayMin: number
  onFloorNight: () => void
  onStrategic: (minutes: number) => void
  onToggle: (id: string) => void
  onOpen: (id: string) => void
  startAsked?: boolean
  /** The projects with steps that could go on today. */
  projects?: ProjectChoice[]
  /** The project picked to work on; general tasks while none is. */
  workOn?: string
  onWorkOn?: (projectId?: string) => void
  onAddSteps?: (projectId: string, stepIds: string[]) => void
}) {
  const [asked, setAsked] = useState(startAsked)
  const picked = pickedMin !== undefined && pickedMin > 0
  const chosen = projects.find((choice) => choice.project.id === workOn)

  if (!asked && !picked) return <button className="card linkcard extra-ask" type="button" onClick={() => setAsked(true)}><span className="row-title">i have extra time</span></button>

  const hide = { label: 'hide', onSelect: () => { setAsked(false); onMinutes(undefined); onWorkOn?.(undefined) } }
  if (weekPaid) return <Card title="extra time" aside={<Menu items={[hide]} />}><Empty>the week is paid</Empty></Card>

  const parts = lengthParts(picked ? pickedMin : 0)
  // A length that is not on the minutes list (one set somewhere else) still shows as what it is.
  const minuteOptions = minuteChoices.includes(parts.minutes) ? minuteChoices : [...minuteChoices, parts.minutes].sort((a, b) => a - b)
  const setLength = (minutes?: number) => { setAsked(true); onMinutes(minutes) }
  const steps = picked && chosen ? fitSteps(chosen.steps, pickedMin) : []

  return <Card title="extra time" aside={<Menu items={[
    { label: floorToday ? 'floor night logged' : 'floor night', onSelect: onFloorNight, disabled: floorToday },
    ...[30, 60, 90].map((minutes) => ({ label: `strategic ${duration(minutes)}`, onSelect: () => onStrategic(minutes) })),
    hide,
  ]} />}>
    <div className="pickers">
      <div className="field length" role="group" aria-label="time available">
        <span>{picked ? `time available · ${duration(pickedMin)}` : 'time available'}</span>
        <div className="chips">
          {quickLengths.map((minutes) => <button key={minutes} type="button" aria-pressed={pickedMin === minutes} className={pickedMin === minutes ? 'selected' : ''} onClick={() => setLength(pickedMin === minutes ? undefined : minutes)}>{duration(minutes)}</button>)}
        </div>
        <div className="length-parts">
          <select aria-label="hours" value={parts.hours} onChange={(event) => setLength(lengthOf(Number(event.target.value), parts.minutes))}>
            {hourChoices.map((hours) => <option key={hours} value={hours}>{hours}h</option>)}
          </select>
          <select aria-label="minutes" value={parts.minutes} onChange={(event) => setLength(lengthOf(parts.hours, Number(event.target.value)))}>
            {minuteOptions.map((minutes) => <option key={minutes} value={minutes}>{minutes}m</option>)}
          </select>
        </div>
      </div>
      {picked && projects.length > 0 && <Field label="work on"><select value={chosen?.project.id ?? ''} onChange={(event) => onWorkOn?.(event.target.value || undefined)}>
        <option value="">general tasks</option>
        {projects.map((choice) => <option key={choice.project.id} value={choice.project.id}>{choice.project.title}</option>)}
      </select></Field>}
      {picked && !chosen && <Segmented label="energy" options={energyOptions} value={energy} onChange={onEnergy} />}
    </div>
    {(floorToday || strategicTodayMin > 0) && <p className="note">{[floorToday && 'floor night', strategicTodayMin > 0 && `strategic ${duration(strategicTodayMin)}`].filter(Boolean).join(' · ')}</p>}
    {picked && chosen && <>
      <ul className="rows">{steps.map((step) => <li className="row" key={step.id}><div className="row-main"><span className="row-title">{step.title}</span></div><span className="row-meta">{duration(step.estimateMin)}</span></li>)}</ul>
      <div className="actions"><button className="primary" type="button" onClick={() => { onAddSteps?.(chosen.project.id, steps.map((step) => step.id)); onWorkOn?.(undefined) }}>add to today</button></div>
    </>}
    {picked && !chosen && (plan.tasks.length
      ? <ul className="rows">{plan.tasks.map((task) => <TaskRow key={task.id} task={task} done={false} onToggle={() => onToggle(task.id)} onOpen={() => onOpen(task.id)} />)}</ul>
      : <Empty>nothing fits this window</Empty>)}
    {picked && !chosen && plan.tasks.length > 0 && <p className="fit">{duration(plan.totalMin)} planned · {duration(Math.max(0, plan.availableMin - plan.totalMin))} open</p>}
  </Card>
}
