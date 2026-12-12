import type { Energy, ProviderTask, Task, TaskMeta } from '../domain/types'
import { isOld } from '../domain/age'
import { currentStore } from '../domain/shopping'
import { projectTasks } from '../domain/taskProjection'

export const personalTaskMetaFile = 'task-meta.v1.json'

export function taskMetadata(tasks: Task[]): TaskMeta[] {
  // A repeating task is not in To Do and has a record of its own (`routineRecords`), so it has none here.
  return tasks.filter((task) => task.domain === 'personal' && !task.recurrence).map((task) => ({
    taskId: task.id,
    notes: task.notes,
    mail: task.mail,
    ...(task.fromEvent ? { fromEvent: task.fromEvent } : {}),
    domain: task.domain,
    estimateMin: task.estimateMin,
    originalEstimateMin: task.originalEstimateMin,
    priority: task.priority,
    planDate: task.planDate,
    hiddenUntil: task.hiddenUntil,
    remindAt: task.remindAt,
    energy: task.energy,
    place: task.place,
    ...(task.spots?.length ? { spots: task.spots } : {}),
    storeType: task.storeType,
    stores: task.stores,
    ordered: task.ordered,
    recurrence: task.recurrence,
    timeWindow: task.timeWindow,
    lastCompletedDate: task.lastCompletedDate,
    metadataComplete: task.metadataComplete,
    triageForTaskId: task.triageForTaskId,
    pinned: task.pinned,
    carries: task.carries,
    projectId: task.projectId,
    kind: task.kind,
    mode: task.mode,
  }))
}

/**
 * To Do tasks nobody has sorted come in as new to sort, unless they are old: a backlog from years ago, or mail
 * flagged long ago that Outlook keeps in its flagged list, is left in To Do and never brought into the app.
 */
export function mergePersonalTasks(
  providerTasks: ProviderTask[],
  metadata: TaskMeta[],
  localAppTasks: Task[] = [],
  now = new Date().toISOString(),
  /** Tasks made here that To Do has not been given yet. They stay until it has them. */
  unsent: ReadonlySet<string> = new Set(),
): Task[] {
  providerTasks = providerTasks.filter((task) => task.domain === 'personal')
  metadata = metadata.filter((item) => item.domain === 'personal').map((item) => item.storeType ? { ...item, storeType: currentStore(item.storeType) } : item)
  const projection = projectTasks(providerTasks, metadata)
  const projected = [
    ...projection.triaged.map((task) => ({ ...task, metadataComplete: task.metadataComplete ?? true })),
    ...projection.untriaged.map(defaultUntriagedTask),
  // An unsorted task can already carry a saved record from an earlier sync, so the age rule reads the flag, not the record's absence.
  ].filter((task) => task.completed || task.metadataComplete !== false || !isOld(task.createdAt, now))
  const providerIds = new Set(providerTasks.map((task) => task.id))
  const appNative = localAppTasks.filter((task) => task.domain === 'personal' && (task.recurrence || unsent.has(task.id)) && !providerIds.has(task.id))
  return [...projected, ...appNative]
}

function defaultUntriagedTask(task: ProviderTask): Task {
  return {
    ...task,
    taskId: task.id,
    estimateMin: 30,
    originalEstimateMin: 30,
    priority: 3,
    energy: 'shallow' as Energy,
    pinned: false,
    carries: 0,
    metadataComplete: false,
  }
}
