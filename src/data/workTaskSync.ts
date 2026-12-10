import type { Energy, Task } from '../domain/types'
import type { WorkProviderTask } from './workBridgeProvider'

/**
 * The bridge's file is the source of truth for the work tasks in it: title, due date, and completion
 * refresh on every sync, while the triage metadata the app owns (estimate, energy, plan date, project)
 * stays local. A task the file already sorted arrives sorted, and one still waiting under new to sort takes the
 * file's sort; once it is sorted here, what was chosen here stands. Routines and tasks created here while the bridge was down are app-native and survive untouched.
 */
export function mergeWorkTasks(providerTasks: WorkProviderTask[], localTasks: Task[]): Task[] {
  const local = new Map(localTasks.filter((task) => task.domain === 'work').map((task) => [task.id, task]))
  const synced = providerTasks.filter((task) => task.domain === 'work').map((remote): Task => {
    const existing = local.get(remote.id)
    const sorted = remote.sorted
    if (existing) {
      const fromFile = sorted && existing.metadataComplete === false
        ? { estimateMin: sorted.estimateMin, originalEstimateMin: sorted.estimateMin, priority: sorted.priority, energy: sorted.energy, hiddenUntil: sorted.hiddenUntil, pinned: sorted.pinned, metadataComplete: true }
        : {}
      return {
        ...existing,
        ...fromFile,
        providerListId: remote.providerListId,
        title: remote.title,
        dueDate: remote.dueDate,
        completed: remote.completed,
        notes: existing.notes || remote.notes || undefined,
      }
    }
    return {
      id: remote.id,
      taskId: remote.id,
      providerListId: remote.providerListId,
      domain: 'work',
      title: remote.title,
      dueDate: remote.dueDate,
      completed: remote.completed,
      notes: remote.notes || undefined,
      estimateMin: sorted?.estimateMin ?? 30,
      originalEstimateMin: sorted?.estimateMin ?? 30,
      priority: sorted?.priority ?? (remote.important ? 1 : 3),
      energy: sorted?.energy ?? ('shallow' as Energy),
      ...(sorted?.hiddenUntil ? { hiddenUntil: sorted.hiddenUntil } : {}),
      pinned: sorted?.pinned ?? false,
      carries: 0,
      metadataComplete: Boolean(sorted),
    }
  })
  const syncedIds = new Set(synced.map((task) => task.id))
  const appNative = localTasks.filter((task) => task.domain === 'work' && !task.providerListId && !syncedIds.has(task.id))
  return [...synced, ...appNative]
}
