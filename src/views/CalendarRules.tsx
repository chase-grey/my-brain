import { useState } from 'react'
import { calendarRules, keptRules, maxDaysAfter, maxDaysBefore, offsetLabel, withPaused, withRule, withoutRule, type CalendarRule, type RuleTask } from '../domain/calendarRules'
import { newId } from '../format'
import { Icon } from '../navIcons'
import type { AppSettings } from '../settings'
import { Card, Field, Segmented, Sheet } from '../ui'

// Calendar rules on settings (issue #84): each makes tasks around the events whose title holds its words.

type When = 'before' | 'on' | 'after'
const whenOptions: { value: When; label: string }[] = [{ value: 'before', label: 'before' }, { value: 'on', label: 'day of' }, { value: 'after', label: 'after' }]
const whenOf = (days: number): When => days < 0 ? 'before' : days > 0 ? 'after' : 'on'

/** One line of what is in a rule: "groceries · a week before, sheets · the day of". */
export function ruleLine(rule: CalendarRule): string {
  return rule.tasks.map((task) => `${task.title} · ${offsetLabel(task.offsetDays)}`).join(', ')
}

function TaskLine({ task, onChange, onRemove }: { task: RuleTask; onChange: (task: RuleTask) => void; onRemove: () => void }) {
  const when = whenOf(task.offsetDays)
  const days = Math.abs(task.offsetDays)
  const setWhen = (next: When) => onChange({ ...task, offsetDays: next === 'on' ? 0 : (next === 'before' ? -1 : 1) * (days || (next === 'before' ? 7 : 1)) })
  const setDays = (value: string) => {
    const count = Math.max(1, Math.min(when === 'before' ? maxDaysBefore : maxDaysAfter, Math.round(Number(value) || 1)))
    onChange({ ...task, offsetDays: when === 'before' ? -count : count })
  }
  return <li className="rule-task">
    <div className="add-line">
      <input aria-label="task" placeholder="task" value={task.title} onChange={(event) => onChange({ ...task, title: event.target.value })} />
      <button className="row-remove" type="button" aria-label={`remove ${task.title || 'task'}`} title="remove" onClick={onRemove}><Icon name="close" size={16} /></button>
    </div>
    <Segmented label="when" options={whenOptions} value={when} onChange={setWhen} />
    {when !== 'on' && <Field label="days"><input inputMode="numeric" min="1" max={when === 'before' ? maxDaysBefore : maxDaysAfter} type="number" value={days} onChange={(event) => setDays(event.target.value)} /></Field>}
  </li>
}

function RuleSheet({ rule, onSave, onDelete, onPause, onClose }: { rule?: CalendarRule; onSave: (rule: CalendarRule) => void; onDelete: () => void; onPause: (paused: boolean) => void; onClose: () => void }) {
  const [match, setMatch] = useState(rule?.match ?? '')
  const [tasks, setTasks] = useState<RuleTask[]>(rule?.tasks.length ? rule.tasks : [{ id: newId('rule-task'), title: '', offsetDays: 0 }])
  const ready = Boolean(match.trim()) && tasks.some((task) => task.title.trim())

  function save(event: React.FormEvent): void {
    event.preventDefault()
    if (!ready) return
    onSave({ ...(rule ?? {}), id: rule?.id ?? newId('rule'), match, tasks })
    onClose()
  }

  return <Sheet title={rule ? 'calendar rule' : 'new calendar rule'} onClose={onClose}>
    <form className="stack" onSubmit={save}>
      <Field label="event title has"><input autoFocus={!rule} placeholder="guests, visit" value={match} onChange={(event) => setMatch(event.target.value)} /></Field>
      <ul className="rule-tasks">{tasks.map((task) => <TaskLine key={task.id} task={task}
        onChange={(next) => setTasks((current) => current.map((item) => item.id === task.id ? next : item))}
        onRemove={() => setTasks((current) => current.filter((item) => item.id !== task.id))} />)}</ul>
      <div className="actions"><button className="secondary" type="button" onClick={() => setTasks((current) => [...current, { id: newId('rule-task'), title: '', offsetDays: 0 }])}>add task</button></div>
      <div className="actions">
        <button className="primary" type="submit" disabled={!ready}>save</button>
        {rule && <button className="plain" type="button" onClick={() => { onPause(!rule.paused); onClose() }}>{rule.paused ? 'resume' : 'pause'}</button>}
        {rule && <button className="plain" type="button" onClick={() => { if (confirm('delete this rule?')) { onDelete(); onClose() } }}>delete</button>}
        <button className="plain" type="button" onClick={onClose}>cancel</button>
      </div>
    </form>
  </Sheet>
}

export function CalendarRulesCard({ settings, onSettings }: { settings: AppSettings; onSettings: React.Dispatch<React.SetStateAction<AppSettings>> }) {
  const rules = calendarRules(settings.calendarRules)
  const [open, setOpen] = useState<CalendarRule | 'new'>()
  const change = (next: (rules: CalendarRule[]) => CalendarRule[]) => onSettings((current) => ({ ...current, calendarRules: keptRules(next(calendarRules(current.calendarRules))) }))

  return <Card title="calendar tasks" icon="calendar">
    {rules.length > 0 && <ul className="rows">{rules.map((rule) => <li className={`row${rule.paused ? ' is-past' : ''}`} key={rule.id}>
      <button className="row-main" type="button" onClick={() => setOpen(rule)}><span className="row-title">{rule.match}</span><small>{[ruleLine(rule), rule.paused ? 'paused' : ''].filter(Boolean).join(' · ')}</small></button>
    </li>)}</ul>}
    <div className="actions"><button className="secondary" type="button" onClick={() => setOpen('new')}>add rule</button></div>
    {open && <RuleSheet rule={open === 'new' ? undefined : open}
      onSave={(rule) => change((current) => withRule(current, rule))}
      onDelete={() => { if (open !== 'new') change((current) => withoutRule(current, open.id)) }}
      onPause={(paused) => { if (open !== 'new') change((current) => withPaused(current, open.id, paused)) }}
      onClose={() => setOpen(undefined)} />}
  </Card>
}
