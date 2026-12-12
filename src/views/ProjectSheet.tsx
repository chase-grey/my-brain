import { useState } from 'react'
import {
  defaultStepMin, fitSteps, newStep, openSteps, stepTask, stepsLeftMin, stepsOf, withSession, withStep, withStepMoved, withStepToggled, withoutStep,
  type ProjectStep,
} from '../domain/projectSteps'
import { blocksFor, type BlockInput } from '../domain/timeBlock'
import { projectLeftMin, projectTasks, taskLine } from '../domain/allTasks'
import type { Project, Task } from '../domain/types'
import { duration, newId } from '../format'
import type { ProductState } from '../productState'
import { isRestingProject, standingLabel, withStanding } from '../domain/standing'
import { Done, Sheet, TaskRow, Toggle } from '../ui'
import { BlockList, BlockTimeSheet } from './BlockTimeSheet'
import { TimeInput } from './TimeInput'
import { QuickAdd } from './QuickAdd'
import { quickDefaults } from '../domain/quickAdd'
import { suggestSplit } from '../domain/projectPlan'
import { ProjectGoals, SubProjects, progressLabel } from './ProjectPlan'

type SetProduct = React.Dispatch<React.SetStateAction<ProductState>>

function StepEditor({ step, first, last, onProduct, onClose }: { step: ProjectStep; first: boolean; last: boolean; onProduct: SetProduct; onClose: () => void }) {
  const [title, setTitle] = useState(step.title)
  const [minutes, setMinutes] = useState<number | undefined>(step.estimateMin)
  const save = () => {
    if (title.trim()) onProduct((current) => withStep(current, { ...step, title: title.trim(), estimateMin: minutes ?? step.estimateMin }))
    onClose()
  }
  return <li className="step-edit">
    <form className="add-line step-add" onSubmit={(event) => { event.preventDefault(); save() }}>
      <input aria-label="step" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} />
      <TimeInput label="time" minutes={minutes} onMinutes={setMinutes} />
      <button className="secondary" type="submit" disabled={!title.trim()}>save</button>
    </form>
    <div className="actions">
      <button className="plain" type="button" disabled={first} onClick={() => onProduct((current) => withStepMoved(current, step.id, -1))}>earlier</button>
      <button className="plain" type="button" disabled={last} onClick={() => onProduct((current) => withStepMoved(current, step.id, 1))}>later</button>
      <button className="plain" type="button" onClick={() => { onProduct((current) => withoutStep(current, step.id)); onClose() }}>remove</button>
    </div>
  </li>
}

/**
 * A project: its steps, kept in the order they would be done, and the two ways time is given to it. `today`
 * takes a length and offers the steps that fit it; `block time` sets a later day aside in the calendar.
 * A standing project says whether it is open or done, and one that is done is reopened with one tap, or by
 * adding a step or a task to it (issue #89).
 */
export function ProjectSheet({ project, product, tasks = [], today, planning = false, canBlock, onProduct, onTask, onOpenTask, onAddTask, onBlock, onUnblock, onDone, onReopen, onProject, onClose }: {
  project: Project
  product: ProductState
  /** Every task of the space; the ones on this project are listed under its steps, with their times. */
  tasks?: Task[]
  today: string
  /** Opened to work on it today: the length is asked for first. */
  planning?: boolean
  canBlock: boolean
  onProduct: SetProduct
  /** Ticks one of the project's tasks off, as on today. */
  onTask?: (id: string) => void
  /** Opens one of the project's tasks, where its time and the rest are changed. */
  onOpenTask?: (id: string) => void
  /** Adds a task to the project from the bar, and stays on it. */
  onAddTask?: (task: Task) => void
  onBlock: (input: BlockInput) => Promise<unknown>
  onUnblock: (id: string) => void
  onDone: () => void
  /** Opens a standing project that was done again. */
  onReopen?: () => void
  /** Opens another project: a sub-project, or the one this was split off from (issue #88). */
  onProject?: (id: string) => void
  onClose: () => void
}) {
  const resting = isRestingProject(project)
  const status = standingLabel(project)
  /** Adding work to a standing project that was done opens it again. */
  const reopenFor = () => { if (resting) onReopen?.() }
  const steps = stepsOf(product, project.id)
  const open = openSteps(product, project.id)
  const done = steps.length - open.length
  const [editing, setEditing] = useState<string>()
  const [title, setTitle] = useState('')
  const [minutes, setMinutes] = useState<number>()
  const [addKey, setAddKey] = useState(0)
  const [length, setLength] = useState<number>()
  // What he ticked or unticked himself. Until then the steps that fit the length are the pick.
  const [picked, setPicked] = useState<string[]>()
  const [blocking, setBlocking] = useState(false)
  const fit = length ? fitSteps(open, length).map((step) => step.id) : []
  const chosen = (picked ?? fit).filter((id) => open.some((step) => step.id === id))
  const chosenMin = open.filter((step) => chosen.includes(step.id)).reduce((sum, step) => sum + step.estimateMin, 0)
  const own = projectTasks(tasks, project.id, today, project.domain)
  const left = projectLeftMin(product, tasks, project.id, today, project.domain)
  const blocks = blocksFor(product.timeBlocks, { projectId: project.id })
  const progress = progressLabel(project, product)
  const parent = project.parentId ? product.projects.find((item) => item.id === project.parentId) : undefined

  function add(event: React.FormEvent): void {
    event.preventDefault()
    if (!title.trim()) return
    reopenFor()
    onProduct((current) => withStep(current, newStep(project.id, title, minutes ?? defaultStepMin, newId('step'))))
    setTitle('')
    setMinutes(undefined)
    setAddKey((value) => value + 1)
  }

  function plan(): void {
    onProduct((current) => withSession(current, project.id, chosen, today))
    onClose()
  }

  return <><Sheet title={project.title} onClose={onClose}>
    <div className="stack project-sheet">
      {status && <p className={`project-status${resting ? '' : ' is-open'}`} aria-label="status">{status}</p>}
      {resting && open.length === 0 && own.length === 0 && <Done label="nothing left" />}
      {open.length > 0 && <ul className="rows steps" aria-label="steps">{open.map((step, index) => editing === step.id
        ? <StepEditor key={step.id} step={step} first={index === 0} last={index === open.length - 1} onProduct={onProduct} onClose={() => setEditing(undefined)} />
        : <TaskRow key={step.id} task={stepTask(step, project)} done={false} hint={step.planDate === today ? 'today' : undefined} onOpen={() => setEditing(step.id)}
          onToggle={() => onProduct((current) => withStepToggled(current, step.id, new Date().toISOString(), () => newId('activity')))} />)}</ul>}
      <form className="add-line step-add" onSubmit={add}>
        <input aria-label="step" placeholder="step" value={title} onChange={(event) => setTitle(event.target.value)} />
        <TimeInput key={addKey} label="time" placeholder={duration(defaultStepMin)} minutes={minutes} onMinutes={setMinutes} optional />
        <button className="secondary" type="submit" disabled={!title.trim()}>add</button>
      </form>
      {own.length > 0 && <section className="project-tasks" aria-label="tasks">
        <h3>tasks</h3>
        <ul className="rows">{own.map(({ task, group }) => <TaskRow key={task.id} task={task} done={false}
          hint={group === 'sort' ? 'new to sort' : taskLine(task, group, today, [])}
          onOpen={onOpenTask ? () => { onOpenTask(task.id); onClose() } : undefined}
          onToggle={() => onTask?.(task.id)} />)}</ul>
      </section>}
      {onAddTask && <QuickAdd domain={project.domain} currentDay={today} projects={[project]} defaults={quickDefaults({ from: 'project', day: today, projectId: project.id })} onAdd={(task) => { reopenFor(); onAddTask(task) }} />}
      {(left > 0 || done > 0 || progress) && <p className="fit">{[left > 0 && `${duration(left)} left`, done > 0 && `${done} done`, progress].filter(Boolean).join(' · ')}</p>}
      {parent && <p className="fit">in {onProject ? <button className="link" type="button" onClick={() => onProject(parent.id)}>{parent.title}</button> : parent.title}</p>}
      <SubProjects project={project} product={product} suggest={suggestSplit(open)} onProduct={onProduct} onOpen={onProject} />
      <ProjectGoals project={project} product={product} today={today} onProduct={onProduct} />

      {open.length > 0 && <section className="project-today" aria-label="today">
        <label className="field"><span>time today</span><TimeInput label="time today" autoFocus={planning} minutes={length} onMinutes={(value) => { setLength(value); setPicked(undefined) }} optional /></label>
        {length !== undefined && <>
          <ul className="rows">{open.map((step) => <li className="row" key={step.id}>
            <Toggle done={chosen.includes(step.id)} label={`${chosen.includes(step.id) ? 'leave out' : 'pick'} ${step.title}`} onToggle={() => setPicked(chosen.includes(step.id) ? chosen.filter((id) => id !== step.id) : [...chosen, step.id])} />
            <div className="row-main"><span className="row-title">{step.title}</span></div>
            <span className="row-meta">{duration(step.estimateMin)}</span>
          </li>)}</ul>
          <p className={`fit${chosenMin > length ? ' is-loud' : ''}`}>{duration(chosenMin)} of {duration(length)}</p>
          <div className="actions"><button className="primary" type="button" disabled={!chosen.length} onClick={plan}>add to today</button></div>
        </>}
      </section>}

      <BlockList blocks={blocks} onUnblock={onUnblock} />
      <label className="check"><input type="checkbox" checked={project.standing === true} onChange={(event) => { const on = event.target.checked; onProduct((current) => withStanding(current, project.id, on)) }} /> standing</label>
      <div className="actions">
        {resting && <button className="primary" type="button" onClick={() => onReopen?.()}>reopen</button>}
        {canBlock && <button className="secondary" type="button" onClick={() => setBlocking(true)}>block time</button>}
        {!resting && <button className="plain" type="button" onClick={() => { onDone(); if (!project.standing) onClose() }}>mark done</button>}
        <button className="plain" type="button" onClick={onClose}>close</button>
      </div>
    </div>
  </Sheet>
    {blocking && <BlockTimeSheet title={project.title} minutes={length ?? (left || undefined)} projectId={project.id} onBlock={onBlock} onClose={() => setBlocking(false)} />}
  </>
}

/** Which project to work on, when there is more than one with steps left. */
export function ProjectPicker({ projects, product, onPick, onClose }: { projects: Project[]; product: ProductState; onPick: (id: string) => void; onClose: () => void }) {
  return <Sheet title="work on a project" onClose={onClose}>
    <ul className="rows">{projects.map((project) => {
      // The steps are what a length of time is fitted to, so the picker shows theirs.
      const left = stepsLeftMin(product, project.id)
      return <li className="row" key={project.id}>
        <button className="row-main" type="button" onClick={() => onPick(project.id)}><span className="row-title">{project.title}</span></button>
        <span className="row-meta">{duration(left)}</span>
      </li>
    })}</ul>
    <div className="actions"><button className="plain" type="button" onClick={onClose}>cancel</button></div>
  </Sheet>
}
