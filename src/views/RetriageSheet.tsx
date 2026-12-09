import { useState } from 'react'
import type { Attachment } from '../companion/attachments'
import { overdueAttachment, withChange } from '../domain/overdue'
import type { Priority, Task } from '../domain/types'
import { duration, shortDate } from '../format'
import { Field, Sheet, Toggle } from '../ui'
import { TimeInput } from './TimeInput'

/**
 * The overdue tasks that are not starred, and three ways through them: change several at once, push them all to one
 * day, or talk them over in the chat.
 */
export function RetriageSheet({ tasks, currentDay, onUpdate, onChat, onClose }: {
  tasks: Task[]
  currentDay: string
  /** Saves the tasks that changed, together. */
  onUpdate: (changed: Task[]) => void
  onChat: (attachment: Attachment) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [dueDate, setDueDate] = useState('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [estimateMin, setEstimateMin] = useState<number>()
  const [pushTo, setPushTo] = useState(currentDay)
  const chosen = tasks.filter((task) => picked.includes(task.id))
  const allPicked = tasks.length > 0 && chosen.length === tasks.length
  const changes = Boolean(dueDate || priority || estimateMin)

  function pick(id: string): void {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  }

  function save(): void {
    if (!chosen.length || !changes) return
    onUpdate(chosen.map((task) => withChange(task, { dueDate: dueDate || undefined, priority: priority || undefined, estimateMin })))
    setPicked([])
  }

  function pushAll(): void {
    if (!pushTo) return
    onUpdate(tasks.map((task) => withChange(task, { dueDate: pushTo })))
  }

  return <Sheet title="retriage overdue tasks" onClose={onClose}>
    <div className="stack retriage">
      <ul className="rows" aria-label="overdue">{tasks.map((task) => <li className="row" key={task.id}>
        <Toggle done={picked.includes(task.id)} label={`${picked.includes(task.id) ? 'leave out' : 'pick'} ${task.title}`} onToggle={() => pick(task.id)} />
        <button className="row-main" type="button" onClick={() => pick(task.id)}><span className="row-title">{task.title}</span><small>{`due ${shortDate(task.dueDate!)} · ${duration(task.estimateMin)}`}</small></button>
      </li>)}</ul>
      <div className="actions"><button className="link" type="button" onClick={() => setPicked(allPicked ? [] : tasks.map((task) => task.id))}>{allPicked ? 'pick none' : 'pick all'}</button></div>

      {chosen.length > 0 && <section aria-label="edit picked">
        <div className="grid-2">
          <Field label="due"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
          <Field label="priority"><select value={priority} onChange={(event) => setPriority(event.target.value ? Number(event.target.value) as Priority : '')}><option value="">as is</option><option value="1">critical</option><option value="2">high</option><option value="3">normal</option><option value="4">low</option></select></Field>
        </div>
        <Field label="time"><TimeInput label="time" placeholder="as is" minutes={estimateMin} onMinutes={setEstimateMin} optional /></Field>
        <div className="actions"><button className="secondary" type="button" disabled={!changes} onClick={save}>{`save ${chosen.length}`}</button></div>
      </section>}

      <section aria-label="push all">
        <Field label="push all to"><input type="date" value={pushTo} min={currentDay} onChange={(event) => setPushTo(event.target.value)} /></Field>
        <div className="actions"><button className="secondary" type="button" disabled={!pushTo} onClick={pushAll}>push all</button></div>
      </section>

      <div className="actions">
        <button className="secondary" type="button" onClick={() => onChat(overdueAttachment(tasks, currentDay))}>chat about these</button>
        <button className="plain" type="button" onClick={onClose}>close</button>
      </div>
    </div>
  </Sheet>
}
