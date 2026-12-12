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

/**
 * The item put on that store's list, or taken off it (issue #74). It stays one item: the first store left is its
 * `storeType`. The last list it is on is not taken away here, so it never drops off every list by a tap; remove does that.
 */
export function withStoreToggled<T extends Pick<Task, 'storeType' | 'stores'>>(task: T, store: StoreType): T {
  const current = itemStores(task)
  const next = current.includes(store) ? current.filter((value) => value !== store) : [...current, store]
  if (!next.length) return task
  return { ...task, storeType: next[0], stores: next.length > 1 ? next : undefined }
}

/** The stores an item is tagged with, as a row says them. */
export function storesLine(item: Pick<Task, 'storeType' | 'stores'>, except?: StoreType): string {
  return itemStores(item).filter((value) => value !== except).map((value) => storeLabel(value).toLowerCase()).join(' · ')
}

/** Where an online item stands: still to buy, ordered, or arrived. Only arrived counts as done. */
export type OrderState = 'needed' | 'ordered' | 'arrived'

/** A store whose list is ticked in two steps, ordered and then arrived. */
export function tracksOrders(storeType: StoreType): boolean {
  return storeType === 'online'
}

export function orderState(task: Pick<Task, 'completed' | 'ordered'>): OrderState {
  if (task.completed) return 'arrived'
  return task.ordered ? 'ordered' : 'needed'
}

/** What a tap does: ordered first, then arrived. One that arrived is needed again. */
export function nextOrderState(state: OrderState): OrderState {
  if (state === 'needed') return 'ordered'
  if (state === 'ordered') return 'arrived'
  return 'needed'
}

/** The item in that state. Arriving clears ordered, so an arrival taken back is needed again. */
export function withOrderState<T extends Pick<Task, 'completed' | 'ordered'>>(task: T, state: OrderState): T {
  return { ...task, completed: state === 'arrived', ordered: state === 'ordered' ? true : undefined }
}

/**
 * A store's list: what is still to buy first, then what was bought, each in the order he set for
 * that store (`order`, item names as `itemName` gives them). Anything he has not placed keeps the
 * order it was added in, after the ones he has.
 */
export function visibleStoreItems(tasks: Task[], storeType: StoreType, order: string[] = []): Task[] {
  const rank = new Map(order.map((name, index) => [name, index]))
  const at = (task: Task) => rank.get(itemName(task.title)) ?? Number.MAX_SAFE_INTEGER
  return tasks
    .filter((task) => task.domain === 'personal' && itemStores(task).includes(storeType))
    .filter((task) => storeType === 'grocery' || !task.completed)
    .sort((a, b) => Number(a.completed) - Number(b.completed) || at(a) - at(b))
}

/** The items whose titles hold what was typed in a list's search, however it was cased or spaced. */
export function searchItems(items: Task[], query: string): Task[] {
  const words = itemName(query).split(' ').filter(Boolean)
  if (!words.length) return items
  return items.filter((item) => {
    const name = itemName(item.title)
    const plain = item.title.toLowerCase()
    return words.every((word) => name.includes(word) || plain.includes(word))
  })
}

/** One word as its singular, by the simple rules: berries, cookies, tomatoes, boxes, eggs. Both sides of a match go through it, so it only has to be the same each time. */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && word.endsWith('ie')) return `${word.slice(0, -2)}y`
  if (word.length > 4 && /(sses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2)
  if (word.length > 5 && word.endsWith('oes')) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1)
  return word
}

/** An item's name however it was typed: lowercase, accents, punctuation and extra spaces gone, each word singular. */
export function itemName(title: string): string {
  return title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(singular).join(' ')
}

/** Edits between two names, a swap of two letters side by side counting as one; and whether every edit was a letter put for another. */
function edits(a: string, b: string): { count: number; swapsOnly: boolean } {
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  const count = d[a.length][b.length]
  // Same length and as many differing letters as edits: every edit replaced a letter (butter, batter).
  const swapsOnly = a.length === b.length && [...a].filter((letter, index) => letter !== b[index]).length === count
  return { count, swapsOnly }
}

/**
 * Two titles that name the same thing to buy: the same once case, spaces, punctuation and plurals
 * are set aside, or a slip of spelling apart. A short name has to match outright; one a letter out
 * is the same from five letters (bananna, brocoli), though a letter put for another only from seven,
 * so butter and batter stay two things; two letters out only in a long name.
 */
export function sameItem(a: string, b: string): boolean {
  const one = itemName(a)
  const two = itemName(b)
  if (!one || !two) return false
  if (one === two || one.replace(/ /g, '') === two.replace(/ /g, '')) return true
  const shorter = Math.min(one.length, two.length)
  if (shorter < 5 || Math.abs(one.length - two.length) > 2) return false
  const { count, swapsOnly } = edits(one, two)
  if (count === 1) return !swapsOnly || shorter >= 7
  return count === 2 && shorter >= 12
}

/** The item already on a list under this title, if there is one. */
export function itemOnList(items: Task[], title: string): Task | undefined {
  return items.find((item) => sameItem(item.title, title))
}

/**
 * The copies of one thing on a list, and the one kept of each: a copy still to buy over one bought,
 * so the item stays needed if any copy was, then the copy on the most stores, then the oldest.
 */
export function duplicateItems(items: Task[]): { keep: Task; drop: Task[] }[] {
  const groups: Task[][] = []
  for (const item of items) {
    const group = groups.find((copies) => copies.some((other) => sameItem(other.title, item.title)))
    if (group) group.push(item)
    else groups.push([item])
  }
  return groups.filter((copies) => copies.length > 1).map((copies) => {
    const open = copies.filter((item) => !item.completed)
    const keep = (open.length ? open : copies).reduce((best, item) => itemStores(item).length > itemStores(best).length ? item : best)
    return { keep, drop: copies.filter((item) => item !== keep) }
  })
}

/** How many names a store's order keeps. A thing taken off the list keeps its place for when it comes back. */
const orderLimit = 500

/** The order he set for each store, as kept in settings (`storeOrder`). Anything unreadable is no order. */
export function storeOrders(kept: string): Partial<Record<StoreType, string[]>> {
  try {
    const parsed = JSON.parse(kept || '{}') as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>)
      .filter(([store, names]) => storeOptions.some((option) => option.value === store) && Array.isArray(names))
      .map(([store, names]) => [store, (names as unknown[]).filter((name): name is string => typeof name === 'string')]))
  } catch {
    return {}
  }
}

/** The settings value with one store's order put in. */
export function withStoreOrder(kept: string, store: StoreType, order: string[]): string {
  return JSON.stringify({ ...storeOrders(kept), [store]: order.slice(0, orderLimit) })
}

/**
 * The store's order with one item moved a place up or down among the items like it on the list
 * (still to buy, or bought). `shown` is the list as it is drawn. Names he had placed that are not
 * on the list now keep where they were.
 */
export function movedOrder(order: string[], shown: Task[], id: string, by: -1 | 1): string[] {
  const item = shown.find((entry) => entry.id === id)
  if (!item) return order
  const group = shown.filter((entry) => entry.completed === item.completed)
  const other = group[group.indexOf(item) + by]
  if (!other) return order
  const name = itemName(item.title)
  const otherName = itemName(other.title)
  if (name === otherName) return order
  const names = [...order]
  for (const entry of shown) {
    const entryName = itemName(entry.title)
    if (!names.includes(entryName)) names.push(entryName)
  }
  const rest = names.filter((entry) => entry !== name)
  rest.splice(rest.indexOf(otherName) + (by > 0 ? 1 : 0), 0, name)
  return rest
}

/**
 * The store's order with one item carried to a place among the items like it on the list (still to buy, or bought), as a
 * drag leaves it (issue #72). `to` is its place in that group, counted as the list is drawn now. Names he had placed that
 * are not on the list keep where they were, and every item on the list is placed, so nothing re-sorts it afterwards.
 */
export function draggedOrder(order: string[], shown: Task[], id: string, to: number): string[] {
  const item = shown.find((entry) => entry.id === id)
  if (!item) return order
  const group = shown.filter((entry) => entry.completed === item.completed)
  const from = group.indexOf(item)
  const target = Math.max(0, Math.min(group.length - 1, Math.round(to)))
  if (target === from) return order
  const name = itemName(item.title)
  const otherName = itemName(group[target].title)
  if (name === otherName) return order
  const names = [...order]
  for (const entry of shown) {
    const entryName = itemName(entry.title)
    if (!names.includes(entryName)) names.push(entryName)
  }
  const rest = names.filter((entry) => entry !== name)
  rest.splice(rest.indexOf(otherName) + (target > from ? 1 : 0), 0, name)
  return rest
}

/**
 * The store's order turned over once (issue #72): the top of what is still to buy goes to the bottom of it and so on, and
 * the same for what was bought. `items` is the whole list as drawn. Names not on the list keep their places after it.
 */
export function flippedOrder(order: string[], items: Task[]): string[] {
  const names = (list: Task[]) => [...new Set(list.map((entry) => itemName(entry.title)).filter(Boolean))]
  const open = names(items.filter((entry) => !entry.completed)).reverse()
  const bought = names(items.filter((entry) => entry.completed)).filter((name) => !open.includes(name)).reverse()
  const onList = new Set([...open, ...bought])
  return [...open, ...bought, ...order.filter((name) => !onList.has(name))]
}

/** The store's order with a newly added item put first, so it is at the top of what is still to buy (issue #73). */
export function addedFirst(order: string[], title: string): string[] {
  const name = itemName(title)
  if (!name) return order
  return [name, ...order.filter((entry) => entry !== name)]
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
