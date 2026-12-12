// A goal's dashboard (issue #44), drawn from its config: each widget from the catalog with the app's own pieces and
// tokens, bound to the numbers `goalData.ts` works out. The wrench opens its settings.

import { useState } from 'react'
import { duration, newId, shortDate } from '../format'
import { Icon } from '../navIcons'
import type { ProductState } from '../productState'
import type { Goal, LifeDomain } from '../domain/types'
import { Card, Field, Sheet } from '../ui'
import { dashboardOf, type Widget } from './catalog'
import { daysBetween, finishedLine, goalDay, goalSeries, goalSteps, goalsOfSlice, withGoalDay, withGoalDone, withGoalEstimate, withGoalHours, type GoalSeries } from './goalData'

type SetProduct = React.Dispatch<React.SetStateAction<ProductState>>

const W = 300
const H = 120
const PAD = 6

/** Hours against the estimate. Once the estimate has moved, the first goal line stays beside the new one. */
export function HoursChart({ series, today, original = true }: { series: GoalSeries; today: string; original?: boolean }) {
  const start = series.start ?? series.points[0]?.day ?? today
  const lastPoint = series.points[series.points.length - 1]?.day
  const end = [series.end, today, lastPoint].filter((day): day is string => Boolean(day)).sort().pop()!
  const span = Math.max(1, daysBetween(start, end))
  const top = Math.max(series.original, series.estimate, series.done, 1) * 1.1
  const x = (day: string) => PAD + (Math.min(span, Math.max(0, daysBetween(start, day))) / span) * (W - PAD * 2)
  const y = (value: number) => H - PAD - (value / top) * (H - PAD * 2)
  const goalEnd = series.end ?? end
  const moved = series.changes.length > 0 && series.original !== series.estimate
  const done = [{ day: start, hours: 0 }, ...series.points]
  const path = done.map((point, index) => `${index ? 'L' : 'M'}${x(point.day).toFixed(1)} ${y(point.hours).toFixed(1)}`).join(' ')
  const changedOn = series.changes[series.changes.length - 1]?.on
  return <svg className="goal-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${series.done}h of ${series.estimate}h`}>
    <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} stroke="var(--border)" />
    {moved && original && <line className="goal-line-original" x1={x(start)} y1={y(0)} x2={x(goalEnd)} y2={y(series.original)} stroke="var(--muted)" strokeDasharray="4 4" />}
    <line className="goal-line" x1={x(start)} y1={y(0)} x2={x(goalEnd)} y2={y(series.estimate)} stroke="var(--accent)" strokeWidth="2" />
    {moved && changedOn && <line x1={x(changedOn)} x2={x(changedOn)} y1={PAD} y2={H - PAD} stroke="var(--border)" strokeDasharray="2 3" />}
    <line x1={x(today)} x2={x(today)} y1={PAD} y2={H - PAD} stroke="var(--border)" />
    <path className="goal-done" d={path} fill="none" stroke="var(--text)" strokeWidth="2" strokeLinejoin="round" />
  </svg>
}

function WidgetView({ widget, goal, product, today, onProduct }: { widget: Widget; goal: Goal; product: ProductState; today: string; onProduct: SetProduct }) {
  if (widget.type === 'burnup') {
    const series = goalSeries(goal, product)
    return <div className="goal-widget">
      <HoursChart series={series} today={today} original={widget.settings?.original !== false} />
      <ul className="slice-facts">
        <li><span>logged</span><small>{series.done}h of {series.estimate}h</small></li>
        <li><span>left</span><small>{series.left}h</small></li>
        {series.changes.length > 0 && series.original !== series.estimate && <li><span>first estimate</span><small>{series.original}h</small></li>}
      </ul>
    </div>
  }
  if (widget.type === 'log') {
    const options = widget.settings?.minutes ?? [30, 60, 120]
    return <div className="goal-widget goal-log" role="group" aria-label={`log time to ${goal.title}`}>
      {options.map((minutes) => <button key={minutes} className="secondary small" type="button" onClick={() => onProduct((current) => withGoalHours(current, goal.id, minutes, new Date().toISOString(), newId('activity')))}>+{duration(minutes)}</button>)}
    </div>
  }
  if (widget.type === 'countdown') {
    const day = goalDay(goal)
    if (!day) return null
    const left = daysBetween(today, day)
    return <ul className="slice-facts goal-widget"><li><span>{shortDate(day)}</span><small className={left < 0 ? 'is-loud' : ''}>{left < 0 ? `${-left} ${left === -1 ? 'day' : 'days'} over` : left === 0 ? 'today' : `${left} ${left === 1 ? 'day' : 'days'} left`}</small></li></ul>
  }
  const steps = goalSteps(product, goal).slice(0, widget.settings?.max ?? 12)
  if (!steps.length) return null
  return <ul className="rows goal-widget">{steps.map((step) => <li className={`row${step.doneAt ? ' is-done' : ''}`} key={step.id}>
    <div className="row-main"><span className="row-title">{step.title}</span></div>
    <span className="row-meta">{step.doneAt ? 'done' : duration(step.estimateMin)}</span>
  </li>)}</ul>
}

/** One goal's dashboard, as a card under its slice. */
export function GoalDashboard({ goal, product, today, onProduct }: { goal: Goal; product: ProductState; today: string; onProduct: SetProduct }) {
  const [settings, setSettings] = useState(false)
  const config = dashboardOf(goal, goalSteps(product, goal).length)
  return <Card className="goal-dashboard" title={goal.title} aside={<button className="icon-button" type="button" aria-label={`settings for ${goal.title}`} title="settings" onClick={() => setSettings(true)}><Icon name="wrench" size={18} /></button>}>
    {config.widgets.map((widget) => <WidgetView key={widget.type} widget={widget} goal={goal} product={product} today={today} onProduct={onProduct} />)}
    {settings && <GoalSettingsSheet goal={goal} today={today} onProduct={onProduct} onClose={() => setSettings(false)} />}
  </Card>
}

/** The wrench: the estimate and the day, each change kept, and finishing the goal. */
export function GoalSettingsSheet({ goal, today, onProduct, onClose }: { goal: Goal; today: string; onProduct: SetProduct; onClose: () => void }) {
  const [estimate, setEstimate] = useState(goal.hoursCommitted ? String(goal.hoursCommitted) : '')
  const [day, setDay] = useState(goalDay(goal) ?? '')
  return <Sheet title={goal.title} onClose={onClose}>
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      onProduct((current) => {
        const withHours = estimate ? withGoalEstimate(current, goal.id, Number(estimate), today) : current
        return day ? withGoalDay(withHours, goal.id, day, today) : withHours
      })
      onClose()
    }}>
      <div className="grid-2">
        <Field label="estimated hours"><input inputMode="decimal" min="0.5" step="0.5" type="number" value={estimate} onChange={(event) => setEstimate(event.target.value)} /></Field>
        <Field label={goal.shape === 'block' ? 'day' : 'by'}><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></Field>
      </div>
      <div className="actions">
        <button className="primary" type="submit">save</button>
        <button className="secondary" type="button" onClick={() => { onProduct((current) => withGoalDone(current, goal.id, today)); onClose() }}>mark done</button>
        <button className="plain" type="button" onClick={onClose}>cancel</button>
      </div>
    </form>
  </Sheet>
}

/** The planned goals of a slice: a dashboard for each still going, then the finished ones with how early. */
export function GoalDashboards({ area, product, today, onProduct }: { area: LifeDomain; product: ProductState; today: string; onProduct: SetProduct }) {
  const { active, finished } = goalsOfSlice(product.goals, area)
  return <>
    {active.map((goal) => <GoalDashboard key={goal.id} goal={goal} product={product} today={today} onProduct={onProduct} />)}
    {finished.length > 0 && <Card title="finished goals">
      <ul className="rows">{finished.map((goal) => <li className="row" key={goal.id}>
        <div className="row-main"><span className="row-title">{goal.title}</span>{goal.metOn && <small>{shortDate(goal.metOn)}</small>}</div>
        <span className={`row-meta${goal.metOn && finishedLine(goal) !== 'done' ? ' is-loud' : ''}`}>{finishedLine(goal)}</span>
      </li>)}</ul>
    </Card>}
  </>
}
