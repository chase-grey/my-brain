import { keptOf, lastDays, streakOf } from '../domain/routine'
import type { Task } from '../domain/types'
import { shortDate } from '../format'
import { Card } from '../ui'

const stateWords = { done: 'done', missed: 'missed', frozen: 'freeze used', off: 'not due', open: 'due' }

/** A repeating task's streak, the freezes it holds, the last five weeks a day at a time, and how many of the last four weeks' days were kept. */
export function RoutineCard({ task, today }: { task: Task; today: string }) {
  const { streak, freezes } = streakOf(task, today)
  const { kept, due } = keptOf(task, today)
  return <Card title="streak" className="streak" aside={freezes > 0 && <span className="count">{freezes === 1 ? '1 freeze' : `${freezes} freezes`}</span>}>
    <p className={`streak-count${streak > 0 ? ' is-loud' : ''}`}><strong>{streak}</strong> {streak === 1 ? 'day' : 'days'}</p>
    <ul className="streak-days" aria-label="last 5 weeks">{lastDays(task, today).map(({ day, state }) => <li key={day} className={`is-${state}`} title={`${shortDate(day)} · ${stateWords[state]}`} />)}</ul>
    {due > 0 && <p className="fit">{kept} of {due} in the last 4 weeks</p>}
  </Card>
}
