import { useEffect, useRef, useState } from 'react'
import { holdUpdates } from '../appUpdate'
import { dueShortcuts, quickTask, quickTimes, type QuickChoice } from '../domain/quickAdd'
import { takesReminder } from '../domain/remind'
import { priorityLabels } from '../domain/taskGuess'
import type { Domain, Priority, Project, Task } from '../domain/types'
import { duration, newId, shortDate } from '../format'
import { Icon } from '../navIcons'
import { TimeInput } from './TimeInput'

type Picker = 'due' | 'time' | 'priority' | 'project' | 'remind'

const priorities: Priority[] = [1, 2, 3, 4]

/** A tap on a chip leaves the cursor in the task's words, so the keyboard stays up. */
const keepFocus = (event: React.MouseEvent) => event.preventDefault()

/**
 * The bar at the bottom of a list of tasks, as in To Do: enter adds the task and leaves the field ready for the next.
 * The chips under it set what is known now; a task with none lit still saves, and waits under new to sort.
 */
export function QuickAdd({ domain, currentDay, projects, defaults = {}, onAdd, className = '' }: {
  domain: Domain
  currentDay: string
  projects: Pick<Project, 'id' | 'title'>[]
  /** What the screen it sits on fills in: today's date on today, the project inside one. */
  defaults?: QuickChoice
  onAdd: (task: Task) => void
  className?: string
}) {
  const [title, setTitle] = useState('')
  const [choice, setChoice] = useState<QuickChoice>(defaults)
  const [picker, setPicker] = useState<Picker>()
  const [customTime, setCustomTime] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const reminds = takesReminder({ domain })
  const set = (changes: QuickChoice) => setChoice((current) => ({ ...current, ...changes }))
  const shortcuts = dueShortcuts(currentDay)
  const project = projects.find((item) => item.id === choice.projectId)

  // Words typed and not yet added are lost by a reload.
  useEffect(() => (title.trim() ? holdUpdates() : undefined), [Boolean(title.trim())])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const task = quickTask({ title, domain, choice, id: newId('task') })
    input.current?.focus()
    if (!task) return
    onAdd(task)
    setTitle('')
    setChoice(defaults)
    setPicker(undefined)
    setCustomTime(false)
  }

  function toggle(next: Picker) {
    setPicker((current) => current === next ? undefined : next)
    if (next === 'time') setCustomTime(Boolean(choice.estimateMin && !(quickTimes as readonly number[]).includes(choice.estimateMin)))
  }

  function pick(changes: QuickChoice) {
    set(changes)
    setPicker(undefined)
  }

  const dueLabel = choice.dueDate ? shortcuts.find((item) => item.value === choice.dueDate)?.label ?? shortDate(choice.dueDate) : 'due'
  const chip = (id: Picker, lit: boolean, label: string) => <button type="button" className={lit ? 'selected' : ''} aria-pressed={lit} aria-expanded={picker === id} onMouseDown={keepFocus} onClick={() => toggle(id)}>{label}</button>
  const option = (key: string, selected: boolean, label: string, onSelect: () => void) => <button key={key} type="button" className={selected ? 'selected' : ''} aria-pressed={selected} onMouseDown={keepFocus} onClick={onSelect}>{label}</button>

  return <form className={`quick-add ${className}`.trim()} onSubmit={submit}>
    <div className="quick-line">
      <input ref={input} aria-label="new task" placeholder="add a task" value={title} onChange={(event) => setTitle(event.target.value)} enterKeyHint="enter" autoComplete="off" />
      <button className="primary" type="submit" onMouseDown={keepFocus} disabled={!title.trim()}>add</button>
    </div>

    {picker === 'due' && <div className="chips quick-options" role="group" aria-label="due">
      {shortcuts.map((item) => option(item.label, choice.dueDate === item.value, item.label, () => pick({ dueDate: item.value })))}
      <input type="date" aria-label="pick a date" value={choice.dueDate ?? ''} onChange={(event) => set({ dueDate: event.target.value || undefined })} />
      {choice.dueDate && option('none', false, 'none', () => pick({ dueDate: undefined }))}
    </div>}
    {picker === 'time' && <div className="chips quick-options" role="group" aria-label="time">
      {quickTimes.map((minutes) => option(String(minutes), !customTime && choice.estimateMin === minutes, duration(minutes), () => { setCustomTime(false); pick({ estimateMin: minutes }) }))}
      {customTime
        ? <TimeInput label="custom" placeholder="custom" autoFocus minutes={choice.estimateMin} onMinutes={(minutes) => set({ estimateMin: minutes })} optional />
        : option('custom', false, 'custom', () => setCustomTime(true))}
    </div>}
    {picker === 'priority' && <div className="chips quick-options" role="group" aria-label="priority">
      {priorities.map((value) => option(String(value), choice.priority === value, priorityLabels[value], () => pick({ priority: value })))}
    </div>}
    {picker === 'project' && <div className="chips quick-options" role="group" aria-label="project">
      {projects.map((item) => option(item.id, choice.projectId === item.id, item.title, () => pick({ projectId: item.id })))}
      {choice.projectId && option('none', false, 'none', () => pick({ projectId: undefined }))}
    </div>}
    {picker === 'remind' && reminds && <div className="chips quick-options" role="group" aria-label="remind me">
      <input type="datetime-local" aria-label="remind me" value={choice.remindAt ?? ''} onChange={(event) => set({ remindAt: event.target.value.slice(0, 16) || undefined })} />
      {choice.remindAt && option('none', false, 'none', () => pick({ remindAt: undefined }))}
    </div>}

    <div className="chips quick-chips" role="group" aria-label="details">
      {chip('due', Boolean(choice.dueDate), dueLabel)}
      {chip('time', Boolean(choice.estimateMin), choice.estimateMin ? duration(choice.estimateMin) : 'time')}
      {chip('priority', Boolean(choice.priority), choice.priority ? priorityLabels[choice.priority] : 'priority')}
      {projects.length > 0 && chip('project', Boolean(project), project?.title ?? 'project')}
      <button type="button" className={choice.starred ? 'selected' : ''} aria-pressed={Boolean(choice.starred)} aria-label="star" onMouseDown={keepFocus} onClick={() => set({ starred: !choice.starred })}><Icon name="star" size={16} /></button>
      {reminds && chip('remind', Boolean(choice.remindAt), choice.remindAt ? `${shortDate(choice.remindAt.slice(0, 10))} ${choice.remindAt.slice(11, 16)}` : 'remind me')}
    </div>
  </form>
}
