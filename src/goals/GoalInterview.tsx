// The goal written in his own words, the interview, and the plan to check before it is put down (issue #44).

import { useState } from 'react'
import type { GuessModel } from '../companion/taskGuesses'
import type { CalendarBlock } from '../data/calendarGraphProvider'
import { RING_DOMAINS } from '../domain/lifeRing'
import type { GoalShape, LifeDomain, Place } from '../domain/types'
import { duration, newId, parseDuration, shortDate } from '../format'
import type { ProductState } from '../productState'
import { Card, Field, Segmented } from '../ui'
import { withPlannedGoal } from './goalData'
import { MAX_ROUNDS, planMinutes, suggestBlockDay, type Answer, type GoalPlan } from './interview'
import { askDashboard, askInterview } from './models'

type SetProduct = React.Dispatch<React.SetStateAction<ProductState>>

export const shapeChoices: { value: GoalShape; label: string }[] = [{ value: 'block', label: 'one sitting' }, { value: 'pace', label: 'a bit at a time' }]
const placeChoices: { value: Place; label: string }[] = [{ value: 'home', label: 'at home' }, { value: 'out', label: 'out' }, { value: 'office', label: 'at work' }]

/** The plan he starts from when there is no model, or the model could not plan it: the goal as one step. */
export const handPlan = (ask: string): GoalPlan => ({ title: ask.trim().slice(0, 80), steps: [{ title: ask.trim().slice(0, 80), minutes: 60 }], shape: 'block', where: 'home' })

export type Stage ={ kind: 'write' } | { kind: 'busy' } | { kind: 'questions'; questions: string[] } | { kind: 'plan'; plan: GoalPlan }

export function GoalInterview({ model, today, calendar = [], onProduct, initial }: {
  /** The cheapest model, where task guesses go; left out with ai off, and the goal is planned by hand. */
  model?: () => Promise<GuessModel | undefined>
  today: string
  calendar?: CalendarBlock[]
  onProduct: SetProduct
  /** Where it starts, for a test. */
  initial?: { ask: string; stage: Stage }
}) {
  const [ask, setAsk] = useState(initial?.ask ?? '')
  const [stage, setStage] = useState<Stage>(initial?.stage ?? { kind: 'write' })
  const [answers, setAnswers] = useState<Answer[]>([])
  const [typed, setTyped] = useState<string[]>([])
  const [rounds, setRounds] = useState(0)
  const [failed, setFailed] = useState(false)

  async function turn(next: Answer[], round: number): Promise<void> {
    setStage({ kind: 'busy' })
    setFailed(false)
    const chosen = model ? await model().catch(() => undefined) : undefined
    if (!chosen) { setStage({ kind: 'plan', plan: handPlan(ask) }); return }
    try {
      const reply = await askInterview(chosen, ask.trim(), next, today, round)
      if (reply && 'questions' in reply) { setTyped(reply.questions.map(() => '')); setStage({ kind: 'questions', questions: reply.questions }); return }
      if (reply) { setStage({ kind: 'plan', plan: reply.plan }); return }
      setFailed(true)
    } catch {
      setFailed(true)
    }
    setStage({ kind: 'plan', plan: handPlan(ask) })
  }

  function reset(): void {
    setAsk(''); setAnswers([]); setTyped([]); setRounds(0); setFailed(false); setStage({ kind: 'write' })
  }

  return <Card className="goal-interview" title="new goal">
    {(stage.kind === 'write' || stage.kind === 'busy') && <form className="stack" onSubmit={(event) => { event.preventDefault(); if (ask.trim()) void turn([], 0) }}>
      <Field label="goal"><textarea rows={3} value={ask} disabled={stage.kind === 'busy'} onChange={(event) => setAsk(event.target.value)} /></Field>
      <button className="primary" type="submit" disabled={!ask.trim() || stage.kind === 'busy'}>{stage.kind === 'busy' ? 'planning' : 'plan it'}</button>
    </form>}
    {stage.kind === 'questions' && <form className="stack questions" onSubmit={(event) => {
      event.preventDefault()
      const next = [...answers, ...stage.questions.map((question, index) => ({ question, answer: typed[index]?.trim() || 'no answer' }))]
      setAnswers(next)
      setRounds(rounds + 1)
      void turn(next, Math.min(MAX_ROUNDS, rounds + 1))
    }}>
      <p className="row-title">{ask}</p>
      {stage.questions.map((question, index) => <Field key={question} label={question.toLowerCase()}><input value={typed[index] ?? ''} onChange={(event) => setTyped(typed.map((value, at) => at === index ? event.target.value : value))} /></Field>)}
      <div className="actions"><button className="primary" type="submit">next</button><button className="plain" type="button" onClick={reset}>cancel</button></div>
    </form>}
    {stage.kind === 'plan' && <PlanForm key={stage.plan.title} plan={stage.plan} failed={failed} today={today} calendar={calendar} onCancel={reset} onAdd={(plan, choice) => {
      const goalId = newId('goal')
      const projectId = newId('project')
      onProduct((current) => withPlannedGoal(current, plan, { ...choice, ask: ask.trim(), today, goalId, projectId, newId: () => newId('step') }))
      reset()
      // The dashboard is laid out by rule at once; the cheapest model may lay it out again from the catalog, once.
      if (!model) return
      const hoursCommitted = Math.round(planMinutes(plan) / 6) / 10
      const shape = choice.shape
      const facts = { title: plan.title, shape, hoursCommitted, ...(choice.day ? shape === 'block' ? { scheduledOn: choice.day } : { targetDate: choice.day } : {}) }
      void model().then((chosen) => chosen && askDashboard(chosen, facts, plan.steps.length)).then((config) => {
        if (config) onProduct((current) => ({ ...current, goals: current.goals.map((goal) => goal.id === goalId && goal.dashboard?.key === config.key ? { ...goal, dashboard: config } : goal) }))
      }).catch(() => {})
    }} />}
  </Card>
}

type Choice = { area: LifeDomain; shape: GoalShape; day?: string }

/** The plan to check: its steps and times, the slice, the shape and the day, before it is put down. */
export function PlanForm({ plan, failed, today, calendar, onAdd, onCancel }: { plan: GoalPlan; failed: boolean; today: string; calendar: CalendarBlock[]; onAdd: (plan: GoalPlan, choice: Choice) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(plan.title)
  const [steps, setSteps] = useState(plan.steps.map((step) => ({ title: step.title, time: duration(step.minutes) })))
  const [area, setArea] = useState<LifeDomain>('projects')
  const [where, setWhere] = useState<Place>(plan.where ?? 'home')
  const minutesOf = (time: string) => parseDuration(time) ?? 0
  const total = steps.reduce((sum, step) => sum + minutesOf(step.time), 0)
  const [shape, setShape] = useState<GoalShape>(plan.shape)
  const suggested = shape === 'block' ? suggestBlockDay(total || 60, today, plan.by, calendar) : undefined
  const [day, setDay] = useState(plan.by ?? '')
  const shownDay = day || (shape === 'block' ? suggested?.day ?? '' : '')
  const kept = steps.filter((step) => step.title.trim() && minutesOf(step.time) > 0)
  return <form className="stack" onSubmit={(event) => {
    event.preventDefault()
    if (!title.trim() || !kept.length) return
    onAdd({ title: title.trim(), steps: kept.map((step) => ({ title: step.title.trim(), minutes: minutesOf(step.time) })), shape, where, ...(plan.by ? { by: plan.by } : {}) }, { area, shape, ...(shownDay ? { day: shownDay } : {}) })
  }}>
    {failed && <p className="note is-error" role="alert">couldn't plan it</p>}
    <Field label="goal"><input value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
    <ul className="rows plan-steps">{steps.map((step, index) => <li className="row" key={index}>
      <input aria-label="step" value={step.title} onChange={(event) => setSteps(steps.map((item, at) => at === index ? { ...item, title: event.target.value } : item))} />
      <input aria-label="time" className="step-time" value={step.time} onChange={(event) => setSteps(steps.map((item, at) => at === index ? { ...item, time: event.target.value } : item))} />
      <button className="icon-button" type="button" aria-label="remove step" onClick={() => setSteps(steps.filter((_, at) => at !== index))}>×</button>
    </li>)}</ul>
    <div className="actions"><button className="link" type="button" onClick={() => setSteps([...steps, { title: '', time: '30m' }])}>add step</button><small>{duration(total)}</small></div>
    <Field label="slice"><select value={area} onChange={(event) => setArea(event.target.value as LifeDomain)}>{RING_DOMAINS.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
    <Segmented label="shape" options={shapeChoices} value={shape} onChange={setShape} />
    <Segmented label="where" options={placeChoices} value={where} onChange={setWhere} />
    <Field label={shape === 'block' ? 'day' : 'by'}><input type="date" value={shownDay} onChange={(event) => setDay(event.target.value)} /></Field>
    {shape === 'block' && suggested && !day && <small>{`${shortDate(suggested.day)} · free from ${suggested.start}`}</small>}
    <div className="actions"><button className="primary" type="submit" disabled={!title.trim() || !kept.length}>add goal</button><button className="plain" type="button" onClick={onCancel}>cancel</button></div>
  </form>
}
