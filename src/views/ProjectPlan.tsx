import { useState } from 'react'
import {
  dumpEntries, goalsOf, projectProgress, splitDump, subProjects, suggestSplit, withDumpedProjects, withProjectGoal, withProjectGoalMet, withSubProject, withoutProjectGoal,
} from '../domain/projectPlan'
import { defaultStepMin, newStep, openSteps, withStep, withoutStep } from '../domain/projectSteps'
import type { Project } from '../domain/types'
import { duration, newId, shortDate } from '../format'
import { Icon } from '../navIcons'
import type { ProductState } from '../productState'
import { Field, Sheet, Toggle } from '../ui'
import { TimeInput } from './TimeInput'

type SetProduct = React.Dispatch<React.SetStateAction<ProductState>>

const day = (value: string) => shortDate(value).replace(/^[a-z]+, /, '')

/** "40% done", how far along a project's steps, sub-projects and goals are, when it has any. */
export function progressLabel(project: Project, product: ProductState): string | undefined {
  const progress = projectProgress(project, product)
  return progress === undefined ? undefined : `${Math.round(progress * 100)}% done`
}

/** A project's goals: each ticked when reached, and a line to add one, with a day when he gives one. */
export function ProjectGoals({ project, product, today, onProduct }: { project: Project; product: ProductState; today: string; onProduct: SetProduct }) {
  const [title, setTitle] = useState('')
  const [by, setBy] = useState('')
  const goals = goalsOf(product, project.id)
  return <section className="project-plan" aria-label="goals">
    <h3>goals</h3>
    {goals.length > 0 && <ul className="rows">{goals.map((goal) => <li className="row" key={goal.id}>
      <Toggle done={!!goal.metOn} label={`${goal.metOn ? 'not reached' : 'reached'} · ${goal.title}`} onToggle={() => onProduct((current) => withProjectGoalMet(current, goal.id, today))} />
      <div className="row-main"><span className="row-title">{goal.title}</span>{goal.by && <small>by {day(goal.by)}</small>}</div>
      <button className="row-remove" type="button" aria-label={`remove ${goal.title}`} title="remove" onClick={() => onProduct((current) => withoutProjectGoal(current, goal.id))}><Icon name="close" size={16} /></button>
    </li>)}</ul>}
    <form className="add-line goal-add" onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) return
      onProduct((current) => withProjectGoal(current, { id: newId('goal'), projectId: project.id, title: title.trim(), ...(by ? { by } : {}) }))
      setTitle('')
      setBy('')
    }}>
      <input aria-label="goal" placeholder="goal" value={title} onChange={(event) => setTitle(event.target.value)} />
      <input aria-label="by" type="date" value={by} onChange={(event) => setBy(event.target.value)} />
      <button className="secondary" type="submit" disabled={!title.trim()}>add</button>
    </form>
  </section>
}

/** A project's sub-projects, each opened on a tap, and a line to split another off. */
export function SubProjects({ project, product, suggest = false, onProduct, onOpen, onAdded }: { project: Project; product: ProductState; /** Offers the split loudly: the project is big. */ suggest?: boolean; onProduct: SetProduct; onOpen?: (id: string) => void; onAdded?: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const children = subProjects(product.projects, project.id)
  return <section className="project-plan" aria-label="sub-projects">
    <h3>sub-projects</h3>
    {suggest && <p className="fit is-loud">big one · split some off</p>}
    {children.length > 0 && <ul className="rows">{children.map((child) => {
      const label = progressLabel(child, product)
      return <li className="row" key={child.id}>
        {onOpen
          ? <button className="row-main" type="button" onClick={() => onOpen(child.id)}><span className="row-title">{child.title}</span>{label && <small>{label}</small>}</button>
          : <div className="row-main"><span className="row-title">{child.title}</span>{label && <small>{label}</small>}</div>}
      </li>
    })}</ul>}
    <form className="add-line" onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) return
      const id = newId('project')
      onProduct((current) => withSubProject(current, project.id, title, id))
      onAdded?.(id)
      setTitle('')
    }}>
      <input aria-label="sub-project" placeholder="sub-project" value={title} onChange={(event) => setTitle(event.target.value)} />
      <button className="secondary" type="submit" disabled={!title.trim()}>add</button>
    </form>
  </section>
}

/** One project of a dump: its steps with their lengths, its sub-projects, and its goals. */
export function ProjectGuide({ project, product, today, place, count, onProduct, onSubProject }: { project: Project; product: ProductState; today: string; /** Which of the dump this is, from 1. */ place: number; count: number; onProduct: SetProduct; onSubProject: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const [minutes, setMinutes] = useState<number>()
  const [addKey, setAddKey] = useState(0)
  const steps = openSteps(product, project.id)
  const parent = project.parentId ? product.projects.find((item) => item.id === project.parentId) : undefined
  const left = steps.reduce((sum, step) => sum + step.estimateMin, 0)
  return <div className="stack project-sheet">
    <p className="fit">{[`${place} of ${count}`, parent && `in ${parent.title}`].filter(Boolean).join(' · ')}</p>
    <section className="project-plan" aria-label="steps">
      <h3>steps</h3>
      {steps.length > 0 && <ul className="rows">{steps.map((step) => <li className="row" key={step.id}>
        <div className="row-main"><span className="row-title">{step.title}</span></div>
        <span className="row-meta">{duration(step.estimateMin)}</span>
        <button className="row-remove" type="button" aria-label={`remove ${step.title}`} title="remove" onClick={() => onProduct((current) => withoutStep(current, step.id))}><Icon name="close" size={16} /></button>
      </li>)}</ul>}
      <form className="add-line step-add" onSubmit={(event) => {
        event.preventDefault()
        if (!title.trim()) return
        onProduct((current) => withStep(current, newStep(project.id, title, minutes ?? defaultStepMin, newId('step'))))
        setTitle('')
        setMinutes(undefined)
        setAddKey((value) => value + 1)
      }}>
        <input aria-label="step" placeholder="step" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} />
        <TimeInput key={addKey} label="time" placeholder={duration(defaultStepMin)} minutes={minutes} onMinutes={setMinutes} optional />
        <button className="secondary" type="submit" disabled={!title.trim()}>add</button>
      </form>
      {left > 0 && <p className="fit">{duration(left)}</p>}
    </section>
    <SubProjects project={project} product={product} suggest={suggestSplit(steps)} onProduct={onProduct} onAdded={onSubProject} />
    <ProjectGoals project={project} product={product} today={today} onProduct={onProduct} />
  </div>
}

/**
 * The projects brain dump (issue #88): every project typed at once, one a line, then each one gone through in
 * turn. A sub-project split off on the way is gone through next, after the project it came from.
 */
export function ProjectDumpSheet({ product, today, onProduct, onClose }: { product: ProductState; today: string; onProduct: SetProduct; onClose: () => void }) {
  const [text, setText] = useState('')
  const [queue, setQueue] = useState<string[]>()
  const [at, setAt] = useState(0)
  const titles = splitDump(text)

  function start(event: React.FormEvent): void {
    event.preventDefault()
    if (!titles.length) return
    const entries = dumpEntries(product.projects, titles, () => newId('project'))
    onProduct((current) => withDumpedProjects(current, entries))
    setQueue(entries.map((entry) => entry.id))
    setAt(0)
  }

  if (!queue) return <Sheet title="brain dump" onClose={onClose}>
    <form className="stack" onSubmit={start}>
      <Field label="projects"><textarea autoFocus rows={8} placeholder="one a line" value={text} onChange={(event) => setText(event.target.value)} /></Field>
      <div className="actions">
        <button className="primary" type="submit" disabled={!titles.length}>next</button>
        <button className="plain" type="button" onClick={onClose}>cancel</button>
      </div>
    </form>
  </Sheet>

  const id = queue[at]
  const project = product.projects.find((item) => item.id === id)
  const last = at >= queue.length - 1
  // A sub-project goes in after the project it came from and any split off it before.
  const addSub = (sub: string) => setQueue((current) => {
    if (!current) return current
    let index = at + 1
    while (index < current.length && product.projects.find((item) => item.id === current[index])?.parentId === id) index += 1
    return [...current.slice(0, index), sub, ...current.slice(index)]
  })

  return <Sheet title={project?.title ?? 'brain dump'} onClose={onClose}>
    {project && <ProjectGuide key={project.id} project={project} product={product} today={today} place={at + 1} count={queue.length} onProduct={onProduct} onSubProject={addSub} />}
    <div className="actions">
      <button className="primary" type="button" onClick={() => last ? onClose() : setAt(at + 1)}>{last ? 'done' : 'next'}</button>
      {at > 0 && <button className="plain" type="button" onClick={() => setAt(at - 1)}>back</button>}
    </div>
  </Sheet>
}
