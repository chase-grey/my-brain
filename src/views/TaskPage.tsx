import { useState } from 'react'
import { itemOnList, shopsFromHome, storeItem, storeOptions, storesLine, visibleStoreItems } from '../domain/shopping'
import type { Attachment } from '../companion/attachments'
import { taskAttachment } from '../companion/attachments'
import type { MailTaskDraft } from '../domain/mailTask'
import { localMoment, notifyStart, takesReminder, upcoming, validClock } from '../domain/remind'
import { placeOptions, priorityLabels, type TaskGuess } from '../domain/taskGuess'
import { placeChoices, type SavedPlace } from '../domain/places'
import type { BlockInput, TimeBlock } from '../domain/timeBlock'
import { repeatChoice, repeatOptions, ruleFor, weekdayOptions, withRule } from '../domain/routine'
import type { Domain, Energy, Place, Priority, Project, StoreType, Task, TimeWindow } from '../domain/types'
import { duration, newId, parseDuration, today } from '../format'
import { Icon } from '../navIcons'
import { Chips, Field, Menu, Segmented } from '../ui'
import { BlockList, BlockTimeSheet } from './BlockTimeSheet'
import { MailNote } from './MailNote'
import { RoutineCard } from './RoutineCard'
import { energyOptions } from './TodayView'

function toggleValue<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value]
}

const isPlace = (value: string): value is Place => placeOptions.some((option) => option.value === value)

/** The places of his own a task keeps: the ones that are still there, or none. */
export function keptSpots(spots: string[], saved: SavedPlace[]): string[] | undefined {
  const kept = spots.filter((id) => saved.some((item) => item.id === id))
  return kept.length ? kept : undefined
}

/** What the new button can start. It opens on a task; the rest are one tap away. */
type NewKind = 'task' | 'buy' | 'note'
const newKinds: { value: NewKind | 'journal'; label: string }[] = [{ value: 'task', label: 'task' }, { value: 'buy', label: 'to buy' }, { value: 'note', label: 'note' }, { value: 'journal', label: 'journal' }]
/** Work has a task and a note: a new entry in the work journal, about a project or none. */
const workKinds: typeof newKinds = [{ value: 'task', label: 'task' }, { value: 'journal', label: 'note' }]
const windowOptions: { value: TimeWindow; label: string }[] = [{ value: 'morning', label: 'morning' }, { value: 'day', label: 'day' }, { value: 'evening', label: 'evening' }, { value: 'anytime', label: 'anytime' }]
const notifyOptions: { value: 'off' | 'on'; label: string }[] = [{ value: 'off', label: 'off' }, { value: 'on', label: 'on' }]
const storeChips =storeOptions.map((store) => ({ value: store.value, label: store.shortLabel.toLowerCase() }))

/** Things to buy, one after another, each on the list of every store picked. */
function BuyForm({ store, have = [], onBuy, onNeedAgain, onCancel }: { store: StoreType; have?: Task[]; onBuy: (item: Task) => void; onNeedAgain?: (id: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('')
  const [stores, setStores] = useState<StoreType[]>([store])
  const [added, setAdded] = useState<Task[]>([])
  const [already, setAlready] = useState(false)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle || !stores.length) return
    // A thing already on one of the picked lists is not added twice; one that was bought is needed again.
    const there = stores.map((value) => itemOnList(visibleStoreItems([...have, ...added], value), cleanTitle)).find(Boolean)
    if (there) {
      if (there.completed) onNeedAgain?.(there.id)
      setAlready(true)
      setTitle('')
      return
    }
    setAlready(false)
    const item = storeItem(cleanTitle, stores, newId('item'))
    onBuy(item)
    setAdded((current) => [item, ...current])
    setTitle('')
  }

  return <form className="stack task-form" onSubmit={submit}>
    <Field label="item"><input autoFocus value={title} onChange={(event) => { setTitle(event.target.value); setAlready(false) }} enterKeyHint="done" required /></Field>
    {already && <p className="note">already on the list</p>}
    <div className="field"><span>stores</span><Chips label="stores" options={storeChips} values={stores} onToggle={(value) => setStores((current) => toggleValue(current, value))} /></div>
    <div className="actions">
      <button className="primary" type="submit" disabled={!title.trim() || !stores.length}>add</button>
      <button className="plain" type="button" onClick={onCancel}>{added.length ? 'done' : 'cancel'}</button>
    </div>
    {added.length > 0 && <ul className="rows" aria-label="added">{added.map((item) => <li className="row" key={item.id}><div className="row-main"><span className="row-title">{item.title}</span><small>{storesLine(item)}</small></div></li>)}</ul>}
  </form>
}

function NoteForm({ onNote, onCancel }: { onNote: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  return <form className="stack task-form" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onNote(name.trim()) }}>
    <Field label="note name"><input autoFocus value={name} onChange={(event) => setName(event.target.value)} enterKeyHint="done" required /></Field>
    <div className="actions">
      <button className="primary" type="submit" disabled={!name.trim()}>add note</button>
      <button className="plain" type="button" onClick={onCancel}>cancel</button>
    </div>
  </form>
}

export function TaskPage({ domain: initialDomain, existingTask, guess, draft, problem, mailAppUrl, projects, onAdd, onUpdate, onDelete, onDone, onNotMine, onChat, onCancel, blocks = [], onBlock, onUnblock, store = 'grocery', onBuy, storeItems, onNeedAgain, onNote, onJournal, savedPlaces = [] }: {
  /** Places of his own, offered under where beside home, work and out. */
  savedPlaces?: SavedPlace[]
  /** What is on the stores' lists now, so a thing to buy is not added twice. */
  storeItems?: Task[]
  /** Puts a bought thing back on its lists, when it is typed again. */
  onNeedAgain?: (id: string) => void
  /** The store a thing to buy starts on: the one last looked at. */
  store?: StoreType
  /** Puts a thing to buy on its stores' lists and stays here for the next one. With this, a new page can be switched from a task. */
  onBuy?: (item: Task) => void
  /** Opens a new note with this name. */
  onNote?: (name: string) => void
  /** Opens today's journal on a new entry. In work this is the note. */
  onJournal?: () => void
  /** Time already blocked in the calendar for this task. */
  blocks?: TimeBlock[]
  /** Blocks time for it in this space's calendar; left out while the calendar cannot be written. */
  onBlock?: (input: BlockInput) => Promise<unknown>
  onUnblock?: (id: string) => void
  domain: Domain
  existingTask?: Task
  /** What the ai made of a task still to be sorted. It fills the form; saving is what confirms it. */
  guess?: TaskGuess
  /** A new task made from an email the mail app handed over. It fills the form with its details open; adding is what makes it. */
  draft?: MailTaskDraft
  /** Why the email could not be read, shown over a form left to fill by hand. */
  problem?: string
  /** Where my mail is, for a task from an email to open its thread there. */
  mailAppUrl?: string
  projects: Project[]
  onAdd: (task: Task) => void
  onUpdate: (task: Task) => void
  onDelete: (id: string) => void
  onDone: (id: string) => void
  onNotMine: (id: string) => void
  /** Hands the task, as the form shows it, to the chat's next message. */
  onChat?: (attachment: Attachment) => void
  onCancel: () => void
}) {
  const domain = existingTask?.domain ?? initialDomain
  const untriaged = existingTask?.metadataComplete === false
  const doneAlready = existingTask ? (existingTask.recurrence ? existingTask.lastCompletedDate === today() : existingTask.completed) : true
  const start = untriaged ? guess : existingTask ? undefined : draft?.guess
  const [title, setTitle] = useState(existingTask?.title ?? draft?.title ?? '')
  const [notes, setNotes] = useState(existingTask?.notes ?? draft?.notes ?? '')
  const [dueDate, setDueDate] = useState(existingTask?.dueDate ?? draft?.dueDate ?? '')
  const [hiddenUntil, setHiddenUntil] = useState(existingTask?.hiddenUntil ?? '')
  const [remindAt, setRemindAt] = useState(() => existingTask?.remindAt ?? upcoming(start?.remindAt, localMoment()) ?? '')
  // Any length can be typed. Words that are not a length keep the last one that was.
  const [timeText, setTimeText] = useState(() => duration(start?.estimateMin ?? existingTask?.estimateMin ?? 30))
  const [estimateMin, setEstimateMin] = useState(start?.estimateMin ?? existingTask?.estimateMin ?? 30)
  const [priority, setPriority] = useState<Priority>(start?.priority ?? existingTask?.priority ?? 3)
  const [energy, setEnergy] = useState<Energy>(start?.energy ?? existingTask?.energy ?? 'shallow')
  const [places, setPlaces] = useState<Place[]>(start?.place ?? existingTask?.place ?? (domain === 'work' ? ['office'] : []))
  // Places of his own, picked beside home, work and out (issue #82). One since deleted is dropped on save.
  const [spots, setSpots] = useState<string[]>(existingTask?.spots ?? [])
  const whereOptions: { value: string; label: string }[] = [...placeOptions, ...placeChoices(savedPlaces)]
  const [storeType, setStoreType] = useState<StoreType | ''>(start?.storeType ?? existingTask?.storeType ?? '')
  const [projectId, setProjectId] = useState(start?.projectId ?? existingTask?.projectId ?? '')
  // A task To Do holds cannot be turned into a repeating one: repeating tasks are kept by the app.
  const canRepeat = !existingTask || Boolean(existingTask.recurrence)
  const [repeat, setRepeat] = useState(() => repeatChoice(existingTask).choice)
  const [repeatOn, setRepeatOn] = useState(() => repeatChoice(existingTask).on)
  const [timeWindow, setTimeWindow] = useState<TimeWindow>(existingTask?.timeWindow ?? 'anytime')
  // A repeating task can notify on its due days, at a time of day of its own and only at its places.
  const [notify, setNotify] = useState(() => Boolean(validClock(existingTask?.notifyAt)))
  const [notifyAt, setNotifyAt] = useState(() => validClock(existingTask?.notifyAt) ?? notifyStart)
  const rule = canRepeat ? ruleFor(repeat, repeatOn) : {}
  const repeats = Boolean(rule.recurrence)
  const reminds = takesReminder({ domain, recurrence: rule.recurrence })
  const notifiable = repeats && domain === 'personal'
  const [showDetails, setShowDetails] = useState(Boolean(existingTask ?? draft))
  const [blocking, setBlocking] = useState(false)
  const [kind, setKind] = useState<NewKind>('task')
  // The email a task was made from stays with it, to read here and open in my mail.
  const mail = existingTask ? existingTask.mail : draft?.mail
  const switches = !existingTask && !draft &&Boolean(domain === 'personal' ? onBuy && onNote && onJournal : onJournal)

  function chooseStore(next: StoreType | '') {
    setStoreType(next)
    if (next && shopsFromHome(next)) {
      setPlaces((current) => [...current.filter((place) => place !== 'out'), ...(current.includes('home') ? [] : ['home' as const])])
      setEnergy('shallow')
    } else if (next) {
      setPlaces((current) => current.includes('out') ? current : [...current, 'out'])
      setEnergy('errand')
    }
  }

  function typeTime(text: string) {
    setTimeText(text)
    const minutes = parseDuration(text)
    if (minutes) setEstimateMin(minutes)
  }

  function addToChat() {
    if (!existingTask || !onChat) return
    const project = projects.find((item) => item.id === projectId)
    onChat(taskAttachment({ id: existingTask.id, title: title.trim() || existingTask.title, notes, dueDate: dueDate || undefined, time: duration(estimateMin), priority: priorityLabels[priority], project: project && { id: project.id, title: project.title } }))
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    const id = existingTask?.id ?? newId('task')
    const base: Task = {
      ...existingTask, id, taskId: existingTask?.taskId ?? id, domain, title: cleanTitle, notes: notes || undefined, mail,
      dueDate: repeats ? undefined : dueDate || undefined, hiddenUntil: repeats ? undefined : hiddenUntil || undefined, remindAt: reminds && remindAt ? remindAt : undefined, completed: existingTask?.completed ?? false,
      estimateMin, originalEstimateMin: existingTask?.originalEstimateMin ?? estimateMin, priority, energy,
      planDate: existingTask?.planDate ?? (showDetails ? today() : undefined),
      place: domain === 'personal' ? (places.length ? places : undefined) : ['office'],
      spots: domain === 'personal' ? keptSpots(spots, savedPlaces) : undefined,
      storeType: domain === 'personal' && storeType && !repeats ? storeType : undefined,
      // The other stores go with the first one: a store changed here is the only one the item is left on.
      stores: domain === 'personal' && storeType && storeType === existingTask?.storeType ? existingTask.stores : undefined,
      projectId: projectId || undefined,
      pinned: existingTask?.pinned ?? false, carries: existingTask?.carries ?? 0,
      metadataComplete: existingTask ? true : showDetails || repeats,
    }
    // A repeating task keeps its days and streak through any change, and says when it was changed for the other devices.
    const task: Task = repeats ? { ...withRule(base, rule, today()), timeWindow, notifyAt: notifiable && notify ? validClock(notifyAt) ?? notifyStart : undefined, changedAt: new Date().toISOString() } : base
    if (existingTask) onUpdate(task)
    else onAdd(task)
  }

  return <>
    <header className="view-head">
      <button className="icon-button" type="button" aria-label="back" onClick={onCancel}><Icon name="back" /></button>
      <h1>{existingTask ? (untriaged ? 'sort task' : 'edit task') : kind === 'buy' ? 'to buy' : kind === 'note' ? 'new note' : 'new task'}</h1>
      {existingTask && <Menu label="task options" items={[
        ...(doneAlready ? [] : [{ label: 'mark done', onSelect: () => onDone(existingTask.id) }]),
        ...(untriaged ? [{ label: 'not mine', onSelect: () => onNotMine(existingTask.id) }] : []),
        ...(onBlock && !doneAlready && !existingTask.recurrence ? [{ label: 'block time', onSelect: () => setBlocking(true) }] : []),
        { label: 'delete', onSelect: () => onDelete(existingTask.id) },
      ]} />}
    </header>

    {switches && <div className="new-kinds"><Segmented label="new" options={domain === 'personal' ? newKinds : workKinds} value={kind} onChange={(value) => { if (value === 'journal') onJournal?.(); else setKind(value) }} /></div>}
    {switches && kind === 'buy' && <BuyForm store={store} have={storeItems} onBuy={onBuy!} onNeedAgain={onNeedAgain} onCancel={onCancel} />}
    {switches && kind === 'note' && <NoteForm onNote={onNote!} onCancel={onCancel} />}

    {problem && <p className="note is-error" role="alert">{problem}</p>}
    {existingTask?.recurrence && <RoutineCard task={existingTask} today={today()} />}
    {kind === 'task' && <form className="stack task-form" onSubmit={submit}>
      <Field label="task"><input autoFocus={!existingTask && !draft} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>

      {showDetails && <>
        {canRepeat && <Field label="repeats"><select value={repeat} onChange={(event) => setRepeat(event.target.value)}>{repeatOptions.filter((option) => option.value !== 'no' || !existingTask).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field>}
        {canRepeat && repeat === 'days' && <div className="field"><span>days</span><Chips label="days" options={weekdayOptions} values={repeatOn.map(String)} onToggle={(value) => setRepeatOn((current) => toggleValue(current, Number(value)))} /></div>}
        {repeats && <div className="field"><span>when</span><Segmented label="when" options={windowOptions} value={timeWindow} onChange={setTimeWindow} /></div>}
        {notifiable && <div className="field"><span>notify</span><Segmented label="notify" options={notifyOptions} value={notify ? 'on' : 'off'} onChange={(value) => setNotify(value === 'on')} /></div>}
        {notifiable && notify && <Field label="notify at"><input type="time" value={notifyAt} onChange={(event) => setNotifyAt(event.target.value)} /></Field>}
        {!repeats && <div className="grid-2">
          <Field label="due"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
          <Field label="hide until"><input type="date" value={hiddenUntil} onChange={(event) => setHiddenUntil(event.target.value)} /></Field>
        </div>}
        {reminds && <Field label="remind me"><input type="datetime-local" value={remindAt} onChange={(event) => setRemindAt(event.target.value.slice(0, 16))} /></Field>}
        <div className="grid-2">
          <Field label="time"><input value={timeText} onChange={(event) => typeTime(event.target.value)} onFocus={(event) => event.target.select()} onBlur={() => setTimeText(duration(estimateMin))} autoComplete="off" autoCapitalize="off" enterKeyHint="done" /></Field>
          <Field label="priority"><select value={priority} onChange={(event) => setPriority(Number(event.target.value) as Priority)}><option value="1">critical</option><option value="2">high</option><option value="3">normal</option><option value="4">low</option></select></Field>
        </div>
        {domain === 'personal' && <>
          <div className="field"><span>energy</span><Segmented label="energy" options={energyOptions} value={energy} onChange={setEnergy} /></div>
          <div className="field"><span>where</span><Chips label="where" options={whereOptions} values={[...places, ...spots]} onToggle={(value) => isPlace(value) ? setPlaces((current) => toggleValue(current, value)) : setSpots((current) => toggleValue(current, value))} /></div>
          {!repeats && <Field label="store"><select value={storeType} onChange={(event) => chooseStore(event.target.value as StoreType | '')}><option value="">none</option>{storeOptions.map((store) => <option key={store.value} value={store.value}>{store.shortLabel.toLowerCase()}</option>)}</select></Field>}
        </>}
        {projects.length > 0 && <Field label="project"><select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">none</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></Field>}
        <Field label="notes"><textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
      </>}
      {mail && <MailNote mail={mail} mailAppUrl={mailAppUrl} />}

      {onUnblock && <BlockList blocks={blocks} onUnblock={onUnblock} />}

      <div className="actions">
        <button className="primary" type="submit" disabled={!title.trim() || (canRepeat && repeat === 'days' && !repeatOn.length)}>{existingTask ? 'save' : 'add task'}</button>
        {!showDetails && <button className="secondary" type="button" onClick={() => setShowDetails(true)}>add details</button>}
        {existingTask && onChat && <button className="secondary" type="button" onClick={addToChat}>add to chat</button>}
        <button className="plain" type="button" onClick={onCancel}>cancel</button>
      </div>
    </form>}
    {blocking && existingTask && onBlock && <BlockTimeSheet title={title.trim() || existingTask.title} minutes={estimateMin} taskId={existingTask.id} onBlock={onBlock} onClose={() => setBlocking(false)} />}
  </>
}
