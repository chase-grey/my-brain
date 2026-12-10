import type { Energy, Priority, ProviderTask } from '../domain/types'
import type { CalendarBlock } from './calendarGraphProvider'
import type { NewProviderTask, ProviderTaskChanges, TaskProvider } from './taskProvider'

type BridgeTask = {
  entryId: string
  subject: string
  dueDate?: string | null
  complete: boolean
  completedOn?: string | null
  importance?: number
  notes?: string
  sort?: unknown
}

/** The bridge's own task list: a file in the work vault. Microsoft To Do is not used for work tasks. */
export const workTaskList = 'work'

/** What a task starts with when the bridge's file already says how it is sorted, as one from an import does. */
export type WorkSort = {
  estimateMin: number
  priority: Priority
  energy: Energy
  hiddenUntil?: string
  pinned: boolean
}

export type WorkProviderTask = ProviderTask & {
  completedOn?: string
  important: boolean
  notes: string
  sorted?: WorkSort
}

const day = /^\d{4}-\d{2}-\d{2}$/

/** Only a whole, sensible sort is taken; anything else leaves the task to be sorted by hand. */
function toSort(value: unknown): WorkSort | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { estimateMin, priority, energy, hiddenUntil, pinned } = value as Record<string, unknown>
  if (typeof estimateMin !== 'number' || !Number.isFinite(estimateMin) || estimateMin <= 0) return undefined
  if (priority !== 1 && priority !== 2 && priority !== 3 && priority !== 4) return undefined
  return {
    estimateMin: Math.round(estimateMin), priority,
    energy: energy === 'deep' || energy === 'errand' ? energy : 'shallow',
    hiddenUntil: typeof hiddenUntil === 'string' && day.test(hiddenUntil) ? hiddenUntil : undefined,
    pinned: pinned === true,
  }
}

function toWorkTask(task: BridgeTask): WorkProviderTask {
  const sorted = toSort(task.sort)
  return {
    id: task.entryId, providerListId: workTaskList, domain: 'work', title: task.subject,
    dueDate: task.dueDate ?? undefined, completed: task.complete, completedOn: task.completedOn ?? undefined,
    important: task.importance === 2, notes: task.notes ?? '',
    ...(sorted ? { sorted } : {}),
  }
}

export type WorkStatus = {
  tasks: number
  calendarItems: number
  inbox: number
  important: number
}

/** The bridge answered, with a refusal. */
export class BridgeStatusError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function toBlock({ id, subject, start, end, isAllDay, free }: CalendarBlock): CalendarBlock {
  return { id, subject, start, end, isAllDay: Boolean(isAllDay), free: Boolean(free) }
}

export class WorkBridgeProvider implements TaskProvider {
  constructor(private readonly baseUrl = 'http://127.0.0.1:47321', private readonly fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  async status(): Promise<WorkStatus> {
    return await this.request<WorkStatus>('/status')
  }

  /** Work events from start up to end, both local dates such as 2026-11-02, read from Outlook on the work pc. */
  async events(start: string, end: string): Promise<CalendarBlock[]> {
    const { events } = await this.request<{ events: CalendarBlock[] }>(`/calendar?start=${start}&end=${end}`)
    return events.map(toBlock)
  }

  /** Blocks time in the work calendar: a busy appointment in Outlook on the work pc, with no one invited. */
  async createBlock(subject: string, start: string, end: string): Promise<CalendarBlock> {
    return toBlock(await this.request<CalendarBlock>('/calendar', { method: 'POST', body: JSON.stringify({ subject, start, end }) }))
  }

  /** One appointment by the id `createBlock` gave, or nothing once it is gone from the calendar. */
  async event(id: string): Promise<CalendarBlock | undefined> {
    try {
      return toBlock(await this.request<CalendarBlock>(`/calendar/${encodeURIComponent(id)}`))
    } catch (error) {
      if (error instanceof BridgeStatusError && error.status === 404) return undefined
      throw error
    }
  }

  /** Takes a block back out. The bridge deletes only an appointment this app made. */
  async deleteEvent(id: string): Promise<void> {
    try {
      await this.request<{ ok: boolean }>(`/calendar/${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch (error) {
      if (error instanceof BridgeStatusError && error.status === 404) return
      throw error
    }
  }

  async listTasks(): Promise<WorkProviderTask[]> {
    return (await this.request<BridgeTask[]>('/tasks')).map(toWorkTask)
  }

  async createTask(_listId: string, task: NewProviderTask): Promise<WorkProviderTask> {
    const body = { title: task.title, dueDate: task.dueDate, notes: task.notes }
    return toWorkTask(await this.request<BridgeTask>('/tasks', { method: 'POST', body: JSON.stringify(body) }))
  }

  async updateTask(task: ProviderTask, changes: ProviderTaskChanges): Promise<WorkProviderTask> {
    if (task.domain !== 'work') throw new Error('task belongs to another space')
    // JSON drops undefined, so an explicit null is how "clear the due date" reaches Outlook.
    const body = 'dueDate' in changes ? { ...changes, dueDate: changes.dueDate ?? null } : changes
    return toWorkTask(await this.request<BridgeTask>(`/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify(body) }))
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetcher(`${this.baseUrl}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } })
    if (!response.ok) {
      const detail = await response.json().then((body: { error?: string }) => body.error, () => undefined)
      throw new BridgeStatusError(response.status, detail || `work bridge returned ${response.status}`)
    }
    return await response.json() as T
  }
}
