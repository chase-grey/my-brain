import type { StoreType, Task } from './types'

export const storeOptions: { value: StoreType; label: string; shortLabel: string }[] = [
  { value: 'grocery', label: 'Grocery store', shortLabel: 'Grocery' },
  { value: 'online', label: 'Online', shortLabel: 'Online' },
  { value: 'hardware', label: 'Hardware store', shortLabel: 'Hardware' },
  { value: 'thrift', label: 'Thrift store', shortLabel: 'Thrift' },
  { value: 'marketplace', label: 'Marketplace', shortLabel: 'Marketplace' },
  { value: 'other', label: 'Other', shortLabel: 'Other' },
]

/** A store saved under a name it no longer has is read as the one it has now. */
export function currentStore(storeType: string | undefined): StoreType | undefined {
  if (storeType === 'amazon') return 'online'
  if (storeType === 'general') return 'other'
  return storeType as StoreType | undefined
}

/** A store that is looked through from home, not driven to. */
export function shopsFromHome(storeType: StoreType): boolean {
  return storeType === 'online' || storeType === 'marketplace'
}

export function storeLabel(storeType: StoreType): string {
  return storeOptions.find((option) => option.value === storeType)?.shortLabel ?? storeType
}

/** The stores an item is on the list of. One item can be on several: it is bought once and leaves them all. */
export function itemStores(task: Pick<Task, 'storeType' | 'stores'>): StoreType[] {
  if (!task.storeType) return []
  return [task.storeType, ...(task.stores ?? []).filter((store) => store !== task.storeType)]
}

/** The stores an item is tagged with, as a row says them. */
export function storesLine(item: Pick<Task, 'storeType' | 'stores'>, except?: StoreType): string {
  return itemStores(item).filter((value) => value !== except).map((value) => storeLabel(value).toLowerCase()).join(' · ')
}

export function visibleStoreItems(tasks: Task[], storeType: StoreType): Task[] {
  return tasks
    .filter((task) => task.domain === 'personal' && itemStores(task).includes(storeType))
    .filter((task) => storeType === 'grocery' || !task.completed)
    .sort((a, b) => Number(a.completed) - Number(b.completed))
}

/** An item for a store's list, or for several. It is an errand unless every store it could come from is looked through from home. */
export function storeItem(title: string, store: StoreType | StoreType[], id: string): Task {
  const stores = storeOptions.map((option) => option.value).filter((value) => (Array.isArray(store) ? store : [store]).includes(value))
  const storeType = stores[0] ?? 'other'
  const fromHome = stores.every(shopsFromHome)
  return {
    id, taskId: id, domain: 'personal', title, completed: false,
    estimateMin: 5, originalEstimateMin: 5, priority: 3,
    energy: fromHome ? 'shallow' : 'errand',
    place: fromHome ? ['home'] : ['out'],
    storeType,
    ...(stores.length > 1 ? { stores } : {}),
    pinned: false, carries: 0, metadataComplete: true,
  }
}
