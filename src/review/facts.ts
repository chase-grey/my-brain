import { CONNECTION_PARTS, areaReading, areaReadings, challengeText, happyLabels, isCheckArea, isConnectionPart, partOf, type ConnectionPart } from '../domain/areas'
import { bodyReading } from '../domain/bodyTracker'
import { goalProgress } from '../domain/goals'
import { dueParts, habitDone } from '../domain/habits'
import { doneOn, dueOn, streakOf } from '../domain/routine'
import { buildLifeRing, RING_DOMAINS } from '../domain/lifeRing'
import { moneyReading, savingRate, snapshotDay, standingText } from '../domain/money'
import { buildWeekReceipt } from '../domain/receipt'
import { bedClock, restReading } from '../domain/rest'
import { ratingOf } from '../domain/sliceRating'
import { cachedJournalDays } from '../journal/days'
import { deviceTripLogs } from '../trips/tripProgress'
import type { Domain, LifeDomain, Task } from '../domain/types'
import type { ProductState } from '../productState'
import type { Bump } from './bumpLog'
import { addDays, inPeriod, keyOf, nextPeriod, previousPeriod, type Period } from './period'

export type Stat = { label: string; value: string }

/** One slice of the wheel as it stood at the end of a period (`percent`) and at the end of the one before (`before`). */
export type SliceShare = { slice: LifeDomain; percent?: number; before?: number }

/**
 * What the app can count about a period without a model. `lines` is the evidence a review may cite;
 * `next` is what the coming period already holds; `slices` is the personal wheel then and the period before (issue #64).
 */
export type Facts = { stats: Stat[]; lines: string[]; next: string[]; slices?: SliceShare[] }

/**
 * Each slice's percent on the wheel as of `day`, worked out the way progress works it out, from what was known by then:
 * a rating, money numbers or workout weeks from after it are left out.
 */
export function slicesOn(product: ProductState, day: string): Partial<Record<LifeDomain, number>> {
  const tracker = product.bodyTracker && product.bodyTracker.weeks.some((item) => item.week <= day) ? bodyReading(product.bodyTracker, day) : undefined
  const snapshots = product.moneySnapshots.filter((item) => snapshotDay(item) <= day)
  const ring = buildLifeRing(product.ringEvidence, product.ringCommitments, day, product.ringOff, tracker, {
    money: snapshots.length ? moneyReading(product.moneyGoals, snapshots, day) : undefined,
    rest: restReading(product.restDays, product.restGoals, day),
    areas: areaReadings(product, day, { projects: product.projects, projectSteps: product.projectSteps, projectGoals: product.projectGoals, activities: product.activities, journalDays: cachedJournalDays().filter((item) => item <= day), logs: deviceTripLogs(day) }),
    ratings: product.sliceRatings.filter((item) => item.on <= day),
  })
  return Object.fromEntries(ring.flatMap((arc) => arc.fill === undefined ? [] : [[arc.domain, Math.round(arc.fill * 100)]]))
}

/** The wheel at the end of a period beside the end of the one before, in the wheel's order. A slice with neither is left out. */
export function sliceShares(product: ProductState, period: Period, today: string): SliceShare[] {
  const lastDay = addDays(period.end, -1) < today ? addDays(period.end, -1) : today
  const now = slicesOn(product, lastDay)
  const then = slicesOn(product, addDays(previousPeriod(period).end, -1))
  return RING_DOMAINS.filter((area) => !product.ringOff.includes(area)).flatMap((slice) => now[slice] === undefined && then[slice] === undefined ? [] : [{
    slice, ...(now[slice] !== undefined ? { percent: now[slice] } : {}), ...(then[slice] !== undefined ? { before: then[slice] } : {}),
  }])
}

export type FactsInput = { domain: Domain; period: Period; today: string; tasks: Task[]; product: ProductState; bumps: Bump[] }

const round1 = (value: number) => Math.round(value * 10) / 10
const hoursOf = (minutes: number) => round1(minutes / 60)
const minutesOf = (activity: { estimateDeltaMin?: number; minutes?: number }) => activity.estimateDeltaMin ?? activity.minutes ?? 0
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export function shortDay(day: string): string {
  return new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase()
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1)
  return counts
}

/** Whether the period holds anything worth a screen: something finished, pushed, logged, or ticked. */
export function hasActivity({ domain, period, product, bumps }: FactsInput): boolean {
  return product.activities.some((item) => item.domain === domain && inPeriod(period, item.occurredAt))
    || bumps.some((bump) => inPeriod(period, bump.on))
    || product.habitEntries.some((entry) => inPeriod(period, entry.date) && entry.completedPartIds.length > 0)
}

export function buildFacts({ domain, period, today, tasks, product, bumps }: FactsInput): Facts {
  const unit = period.kind
  const lines: string[] = []
  const stats: Stat[] = []
  const lastDay = addDays(period.end, -1) < today ? addDays(period.end, -1) : today
  const activities = product.activities.filter((item) => item.domain === domain)
  const within = activities.filter((item) => inPeriod(period, item.occurredAt))
  const open = tasks.filter((task) => task.domain === domain && !task.completed && !task.recurrence && !task.storeType)

  // Finished against pushed.
  const completions = activities.filter((item) => item.kind === 'task-completed')
  const done = completions.filter((item) => inPeriod(period, item.occurredAt))
  const pushed = bumps.filter((bump) => inPeriod(period, bump.on))
  const pushedTasks = new Set(pushed.map((bump) => bump.taskId))
  const byPeriod = countBy(completions, (item) => keyOf(unit, item.occurredAt.slice(0, 10)))
  const earlier = [...byPeriod].filter(([key]) => key < period.key)
  const before = earlier.sort(([a], [b]) => b.localeCompare(a))[0]
  stats.push({ label: 'done', value: String(done.length) }, { label: 'bumped', value: String(pushedTasks.size) })
  lines.push(`tasks finished: ${done.length} (${hoursOf(done.reduce((sum, item) => sum + minutesOf(item), 0))}h of estimates)${before ? `; the ${unit} before: ${before[1]}` : ''}`)
  if (earlier.length >= 3 && done.length > Math.max(...earlier.map(([, count]) => count))) lines.push(`most tasks finished in any ${unit} on record (${earlier.length} earlier ${unit}s)`)
  lines.push(`tasks bumped: ${pushedTasks.size} (${plural(pushed.length, 'time')} in all)`)
  if (done.length + pushedTasks.size > 0) {
    const rate = Math.round(done.length / (done.length + pushedTasks.size) * 100)
    stats.push({ label: 'finished vs bumped', value: `${rate}%` })
    lines.push(`finished ${rate}% of the tasks that were either finished or bumped`)
  }
  const allPushes = countBy(bumps, (bump) => bump.taskId)
  const repeats = open.filter((task) => (allPushes.get(task.id) ?? 0) >= 2).sort((a, b) => allPushes.get(b.id)! - allPushes.get(a.id)!)
  for (const task of repeats.slice(0, 5)) {
    const first = bumps.find((bump) => bump.taskId === task.id)!
    lines.push(`still open, bumped ${allPushes.get(task.id)} times since ${shortDay(first.on)}: "${task.title}"`)
  }
  const overdue = open.filter((task) => task.dueDate && task.dueDate < today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
  if (overdue.length) lines.push(`${plural(overdue.length, 'open task')} past due; oldest "${overdue[0].title}", due ${shortDay(overdue[0].dueDate!)}`)

  // The weekly target.
  const weeks = product.commitments.filter((item) => item.domain === domain && inPeriod(period, item.weekStart))
  const receipts = weeks.map((week) => buildWeekReceipt(week, activities, product.dayOverrides))
  if (unit === 'week' && receipts[0]) {
    const receipt = receipts[0]
    stats.push({ label: 'weekly target', value: `${hoursOf(receipt.clearedMin)} of ${hoursOf(receipt.plannedMin)}h` })
    lines.push(`weekly target: cleared ${hoursOf(receipt.clearedMin)}h of ${hoursOf(receipt.plannedMin)}h (${receipt.paid ? 'met' : `${hoursOf(receipt.remainingMin)}h short`})`)
  } else if (receipts.length) {
    const met = receipts.filter((receipt) => receipt.paid).length
    stats.push({ label: 'weekly targets met', value: `${met} of ${receipts.length}` })
    lines.push(`weekly targets met: ${met} of ${receipts.length} weeks`)
  }

  // Goals: time given, where they stand, and how often the promise itself moved.
  const goals = product.goals.filter((goal) => goal.domain === domain && goal.status !== 'abandoned')
  let goalMin = 0
  for (const goal of goals) {
    const projects = new Set(product.projects.filter((project) => project.goalId === goal.id).map((project) => project.id))
    const minutes = within.filter((item) => item.projectId && projects.has(item.projectId)).reduce((sum, item) => sum + minutesOf(item), 0)
    goalMin += minutes
    const progress = goalProgress(goal, product.projects, activities, lastDay)
    const moved = goal.revisions.filter((revision) => inPeriod(period, revision.on)).map((revision) =>
      revision.field === 'date' ? `date moved from ${revision.from ? shortDay(String(revision.from)) : 'unset'} to ${revision.to ? shortDay(String(revision.to)) : 'unset'} on ${shortDay(revision.on)}` : `${revision.field} changed ${revision.from} to ${revision.to} on ${shortDay(revision.on)}`)
    const standing = progress.shape === 'block'
      ? progress.state === 'missed' ? `missed its day, ${shortDay(progress.scheduledOn!)}` : progress.state === 'scheduled' ? `set for ${shortDay(progress.scheduledOn!)}` : progress.state
      : `${hoursOf(minutes)}h this ${unit}, ${progress.hoursDone}h${progress.hoursCommitted ? ` of ${progress.hoursCommitted}h` : ''} overall, ${progress.state}`
    lines.push(`${goal.horizon} goal "${goal.title}": ${[standing, ...moved].join('; ')}`)
  }
  if (goals.length) stats.push({ label: 'goal hours', value: `${hoursOf(goalMin)}h` })

  // Life areas, most important first: what was promised for 28 days, scaled to the period.
  const days = Math.max(1, Math.round((Date.parse(addDays(lastDay, 1)) - Date.parse(period.start)) / 86_400_000))
  const areas = RING_DOMAINS.filter((area) => !product.ringOff.includes(area))
  // A percent he gave a slice himself is his word on it, said beside whatever was counted.
  for (const area of areas.flatMap((item) => item === 'connection' ? [item, ...CONNECTION_PARTS] : [item])) {
    const rating = ratingOf(product.sliceRatings, area, lastDay)
    if (rating && rating.on <= lastDay) lines.push(`life area ${isConnectionPart(area) ? `connection, ${area}` : area}: he rated it ${rating.percent}% himself on ${shortDay(rating.on)}${rating.due ? ' and has not rated it since' : ''}`)
  }
  areas.forEach((area, index) => {
    if (area === 'body' && product.bodyTracker) {
      const tracker = product.bodyTracker
      const weeks = tracker.weeks.filter((item) => !item.inProgress && inPeriod(period, item.week))
      const said = weeks.length ? [`${weeks.filter((item) => item.result === 'hit').length} of ${weeks.length} weeks hit every training goal`] : []
      if (inPeriod(period, tracker.asOf)) {
        if (tracker.streak > 0) said.push(`${tracker.streak} week streak`)
        if (tracker.goals.open > 0) said.push(`${tracker.goals.onPace} of ${tracker.goals.open} committed goals on pace`)
      }
      if (said.length) lines.push(`life area body (importance ${index + 1} of ${areas.length}): ${said.join(', ')}`)
      return
    }
    if (area === 'money' && product.moneyGoals.length) {
      const money = moneyReading(product.moneyGoals, product.moneySnapshots, lastDay)!
      const read = product.moneySnapshots.some((item) => item.on && inPeriod(period, item.on))
      const said = money.standings.map((standing) => `"${standing.goal.title}" ${standingText(standing)}`)
      const saving = savingRate(product.moneySnapshots.filter((item) => snapshotDay(item) <= lastDay))
      if (saving) said.push(`saving ${Math.round(saving.rate * 100)}% of income`)
      lines.push(`life area money (importance ${index + 1} of ${areas.length}): ${read ? '' : `no new numbers this ${unit}; `}${said.join('; ')}`)
      return
    }
    const rest = area === 'rest' ? restReading(product.restDays.filter((item) => inPeriod(period, item.day)), product.restGoals, lastDay) : undefined
    if (rest) {
      const said = [
        ...(rest.sleep ? [`${rest.sleep.met} of ${rest.sleep.judged} nights reached the ${round1(rest.sleep.goalMin / 60)}h sleep goal, averaging ${round1(rest.sleep.averageMin / 60)}h`] : []),
        ...(rest.screen ? [`${rest.screen.met} of ${rest.screen.judged} days stayed under the ${round1(rest.screen.goalMin / 60)}h screen time limit, averaging ${round1(rest.screen.averageMin / 60)}h`] : []),
        ...(rest.bed ? [`${rest.bed.met} of ${rest.bed.judged} nights asleep by ${bedClock(rest.bed.goalMin)}, averaging ${bedClock(rest.bed.averageMin)}`] : []),
      ]
      lines.push(`life area rest (importance ${index + 1} of ${areas.length}): ${said.join('; ')}`)
      return
    }
    if (isCheckArea(area)) {
      // His own answers, his challenges, and what he chose to log. Nothing here is scored again.
      const journalDays = cachedJournalDays()
      // Trips that have begun count in mind, and in connection when they were with people (issue #84).
      const tripped = deviceTripLogs(lastDay)
      const reading = areaReading(area, product, lastDay, { projects: product.projects, projectSteps: product.projectSteps, projectGoals: product.projectGoals, activities: product.activities, journalDays, logs: tripped })
      // Connection is three slices; each thing and challenge is said with the one it is in.
      const where = (item: { part?: ConnectionPart }) => area === 'connection' ? `${partOf(item)}, ` : ''
      const said = [
        ...reading.things.filter((item) => item.thing.happy).map(({ thing, due }) => `${where(thing)}${thing.title}: ${happyLabels[thing.happy!]} with how often, said ${shortDay(thing.happyOn!)}${due ? ' and not asked since' : ''}${thing.streak !== undefined ? `, streak ${thing.streak}` : ''}`),
        ...reading.things.filter((item) => !item.thing.happy).map(({ thing }) => `${where(thing)}${thing.title}: never answered`),
        ...[...reading.challenges, ...reading.past.filter((item) => inPeriod(period, item.challenge.by ?? item.challenge.metOn ?? ''))].map((item) => `${where(item.challenge)}challenge "${item.challenge.title}" ${challengeText(item)}${item.challenge.by ? `, by ${shortDay(item.challenge.by)}` : ''}`),
      ]
      const logs = product.areaLogs.filter((log) => log.area === area && inPeriod(period, log.on))
      if (logs.length) said.push(`logged ${logs.length} ${logs.length === 1 ? 'time' : 'times'}${logs.some((log) => log.note) ? `: ${logs.filter((log) => log.note).slice(-5).map((log) => `"${log.note}" ${shortDay(log.on)}`).join(', ')}` : ''}`)
      const trips = tripped.filter((log) => log.area === area && inPeriod(period, log.on))
      if (trips.length) said.push(`${plural(trips.length, 'trip')}: ${trips.slice(-5).map((log) => `${where(log)}"${log.note}"${log.withPeople?.length ? ` with ${log.withPeople.join(', ')}` : ''} ${shortDay(log.on)}`).join(', ')}`)
      if (area === 'mind') {
        const journaled = journalDays.filter((day) => inPeriod(period, day)).length
        const read = new Set(product.books.flatMap((book) => book.readOn).filter((day) => inPeriod(period, day))).size
        const finished = product.books.filter((book) => book.finishedOn && inPeriod(period, book.finishedOn))
        if (journaled) said.push(`journaled ${plural(journaled, 'day')}`)
        if (read) said.push(`read on ${plural(read, 'day')}`)
        if (finished.length) said.push(`finished ${finished.map((book) => `"${book.title}"`).join(', ')}`)
      }
      if (said.length) {
        lines.push(`life area ${area} (importance ${index + 1} of ${areas.length}): ${said.join('; ')}`)
        return
      }
    }
    const promised = product.ringCommitments.find((item) => item.domain === area)?.commitment28 ?? 0
    if (!promised) return
    const logged = product.ringEvidence.filter((item) => item.domain === area && inPeriod(period, item.on)).reduce((sum, item) => sum + item.value, 0)
    lines.push(`life area ${area} (importance ${index + 1} of ${areas.length}): ${round1(logged)} logged against ${round1(promised * days / 28)} promised`)
  })

  // The wheel as it stood when the period ended, beside the period before (issue #64). Personal only: work has no wheel.
  const slices = domain === 'personal' ? sliceShares(product, period, today) : []
  const percent = (value?: number) => value === undefined ? 'no reading' : `${value}%`
  if (slices.length) lines.push(`life wheel at the end of the ${unit}: ${slices.map((item) => `${item.slice} ${percent(item.percent)} (the ${unit} before: ${percent(item.before)})`).join(', ')}`)

  // Habits.
  let dueDays = 0
  let keptDays = 0
  for (const habit of product.habits.filter((item) => item.domain === domain && item.countsTowardStreak)) {
    let due = 0
    let kept = 0
    for (let day = period.start; day <= lastDay; day = addDays(day, 1)) {
      if (!dueParts(habit, day).length) continue
      due += 1
      if (habitDone(habit, product.habitEntries, day)) kept += 1
    }
    if (!due) continue
    dueDays += due
    keptDays += kept
    lines.push(`habit "${habit.title}": ${kept} of ${plural(due, 'day')}`)
  }
  // Repeating tasks: the days each was due and done, and the streak it stands at.
  for (const task of tasks.filter((item) => item.domain === domain && item.recurrence)) {
    let due = 0
    let kept = 0
    for (let day = period.start; day <= lastDay; day = addDays(day, 1)) {
      if (!dueOn(task, day)) continue
      due += 1
      if (doneOn(task, day)) kept += 1
    }
    if (!due) continue
    dueDays += due
    keptDays += kept
    lines.push(`habit "${task.title}": ${kept} of ${plural(due, 'day')}, streak ${streakOf(task, lastDay).streak}`)
  }
  if (dueDays) stats.push({ label: 'habits', value: `${Math.round(keptDays / dueDays * 100)}%` })

  const seen = new Set(within.filter((item) => item.kind === 'connection').flatMap((item) => item.withPeople ?? []))
  if (domain === 'personal') lines.push(`people seen: ${seen.size}`)
  for (const rest of product.restCheckIns.filter((item) => inPeriod(period, item.createdAt))) lines.push(`rest check-in ${shortDay(rest.createdAt)}: ${rest.rating} of 10`)

  // What the coming period already holds.
  const coming = nextPeriod(period)
  const next: string[] = []
  for (const goal of goals.filter((item) => item.status === 'active')) {
    const progress = goalProgress(goal, product.projects, activities, today)
    if (progress.shape === 'block') {
      if (progress.scheduledOn && inPeriod(coming, progress.scheduledOn)) next.push(`${goal.title} · ${shortDay(progress.scheduledOn)}`)
      else if (progress.state === 'unscheduled' || progress.state === 'missed') next.push(`${goal.title} · needs a day`)
    } else if (progress.state === 'behind') {
      next.push(`${goal.title} · ${round1(progress.expectedHours! - progress.hoursDone)}h behind`)
    }
  }
  const due = open.filter((task) => task.dueDate && inPeriod(coming, task.dueDate)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
  for (const task of due.slice(0, 5)) next.push(`${task.title} · due ${shortDay(task.dueDate!)}`)
  for (const task of repeats.slice(0, 3)) if (!due.includes(task)) next.push(`${task.title} · bumped ${allPushes.get(task.id)} times`)

  return { stats, lines, next: next.slice(0, 8), ...(slices.length ? { slices } : {}) }
}
