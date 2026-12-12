import { useEffect, useRef, useState } from 'react'
import {
  addedFirst, draggedOrder, flippedOrder, itemOnList, itemStores, movedOrder, nextOrderState, orderState, searchItems, storeItem, storeLabel, storeOptions, storeOrders, storesLine, tracksOrders, visibleStoreItems,
  type OrderState,
} from '../domain/shopping'
import type { StoreType, Task } from '../domain/types'
import { newId } from '../format'
import { Icon } from '../navIcons'
import { useHeldPlace } from '../scrollPlace'
import { Card, Empty, Menu, Sheet, Toggle } from '../ui'

/** What the list shows, as one string that changes whenever a row comes, goes, moves or is ticked. */
export function placeKey(store: StoreType, shown: Task[]): string {
  return `${store}|${shown.map((item) => `${item.id}${item.completed ? '+' : ''}${item.ordered ? '~' : ''}`).join(',')}`
}

/** How long a press is held on a row before it counts as a long press. */
export const longPressMs = 550

/**
 * What a long press on a row does: open the store picker on every list, wherever the item's stores can be changed
 * (issue #74). Without that, an online list keeps its old long press, back to needed.
 */
export function longPressAction(canPick: boolean, twoStep: boolean): 'pick' | 'needed' | undefined {
  if (canPick) return 'pick'
  return twoStep ? 'needed' : undefined
}

/** The store lists, each with a check where the item is on it; a tap puts it on that list or takes it off. Tapping outside closes it. */
export function StorePicker({ item, onToggleStore, onNeedAgain, onClose }: {
  item: Task
  onToggleStore: (store: StoreType) => void
  /** Offered for an online item that was ordered, the one thing a long press did before. */
  onNeedAgain?: () => void
  onClose: () => void
}) {
  const on = itemStores(item)
  return <Sheet title={item.title} onClose={onClose}>
    <div className="store-picks" role="group" aria-label="stores">{storeOptions.map((store) => {
      const picked = on.includes(store.value)
      // The last list it is on stays: an item is taken off every list with remove.
      return <button key={store.value} type="button" aria-pressed={picked} className={picked ? 'selected' : ''} disabled={picked && on.length === 1}
        onClick={() => onToggleStore(store.value)}>
        <span>{store.shortLabel.toLowerCase()}</span>{picked && <Icon name="check" size={16} />}
      </button>
    })}</div>
    {onNeedAgain && <button className="secondary store-picks-again" type="button" onClick={() => { onNeedAgain(); onClose() }}>need again</button>}
  </Sheet>
}

/** The check on an online item: empty while needed, a parcel once ordered, filled once it arrived. */
export function OrderToggle({ state, title, onTap }: { state: OrderState; title: string; onTap: () => void }) {
  const [ticked, setTicked] = useState(false)
  const label = state === 'needed' ? `ordered ${title}` : state === 'ordered' ? `arrived ${title}` : `need again ${title}`
  return <button className={`toggle is-${state}${state === 'arrived' && ticked ? ' is-ticked' : ''}`} type="button" aria-pressed={state === 'arrived' ? true : state === 'ordered' ? 'mixed' : false} aria-label={label}
    onClick={() => { setTicked(state === 'ordered'); onTap() }}>
    <span>{state === 'ordered' && <Icon name="box" size={14} />}{state === 'arrived' && <Icon name="check" size={14} />}</span>
  </button>
}

export function StoresView({ activeStore, tasks, order = '', onStore, onToggle, onOrderState, onStoreToggle, onAdd, onDelete, onOrder }: {
  activeStore: StoreType
  tasks: Task[]
  /** The order each store's list is kept in, as settings hold it (`storeOrder`). */
  order?: string
  onStore: (store: StoreType) => void
  onToggle: (id: string) => void
  /** Moves an online item to needed, ordered or arrived. Without it the online list ticks like any other. */
  onOrderState?: (id: string, state: OrderState) => void
  /** Puts an item on a store's list or takes it off. With it, a long press on a row opens the store picker. */
  onStoreToggle?: (id: string, store: StoreType) => void
  onAdd: (task: Task) => void
  onDelete?: (id: string) => void
  onOrder?: (store: StoreType, names: string[]) => void
}) {
  /** What is typed in the one field: it filters the list as it is typed, and is added on enter or `add` (issue #73). */
  const [title, setTitle] = useState('')
  const [arranging, setArranging] = useState(false)
  /** The item a duplicate pointed to, lit until the next thing is typed. */
  const [found, setFound] = useState<string>()
  /** The item just added, brought into view once it is drawn. */
  const [added, setAdded] = useState<string>()
  /** The row being carried by its grip, and the order as it stands while it is carried; kept only when it is let go (issue #72). */
  const [drag, setDrag] = useState<{ id: string; names: string[] }>()
  const kept = storeOrders(order)[activeStore] ?? []
  const names = drag?.names ?? kept
  const items = visibleStoreItems(tasks, activeStore, names)
  const shown = searchItems(items, title)
  const label = storeLabel(activeStore).toLowerCase()
  const twoStep = Boolean(onOrderState) && tracksOrders(activeStore)
  /** The press being held on a row, and whether the last one was long, so its release is not also a tap. */
  const pressTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pressedLong = useRef(false)
  useEffect(() => () => clearTimeout(pressTimer.current), [])
  /** The item whose stores are being picked, by id so the picker follows it as it changes. */
  const [picking, setPicking] = useState<string>()
  const pickedItem = picking ? tasks.find((task) => task.id === picking) : undefined
  const pressDoes = longPressAction(Boolean(onStoreToggle), twoStep)

  function pressStart(item: Task) {
    clearTimeout(pressTimer.current)
    pressedLong.current = false
    if (!pressDoes || arranging) return
    pressTimer.current = setTimeout(() => {
      pressedLong.current = true
      if (pressDoes === 'pick') setPicking(item.id)
      else if (orderState(item) !== 'needed') onOrderState?.(item.id, 'needed')
    }, longPressMs)
  }

  function pressEnd() {
    clearTimeout(pressTimer.current)
  }

  /** The release of a long press is not a tap. */
  function releasedLong(): boolean {
    if (!pressedLong.current) return false
    pressedLong.current = false
    return true
  }

  function tap(item: Task) {
    if (releasedLong()) return
    onOrderState?.(item.id, nextOrderState(orderState(item)))
  }

  useEffect(() => { setFound(undefined); setAdded(undefined); setArranging(false); setPicking(undefined); setDrag(undefined) }, [activeStore])
  // The list stays where he is through a tick, an untick, a delete, a move or a sync; what was just added, or the item a duplicate
  // pointed to, is brought into view clear of the tab bar and the keyboard (issue #40).
  useHeldPlace(placeKey(activeStore, shown), found ? `store-item-${found}` : added ? `store-item-${added}` : undefined)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    setTitle('')
    // A thing already on the list is not added twice. One that was bought is needed again.
    const there = itemOnList(items, cleanTitle)
    if (there) {
      if (there.completed) onToggle(there.id)
      setAdded(undefined)
      setFound(there.id)
      return
    }
    setFound(undefined)
    const item = storeItem(cleanTitle, activeStore, newId('item'))
    setAdded(item.id)
    // A new item goes at the top of the list.
    onOrder?.(activeStore, addedFirst(names, cleanTitle))
    onAdd(item)
  }

  function move(id: string, by: -1 | 1) {
    onOrder?.(activeStore, movedOrder(names, shown, id, by))
  }

  /** A row is picked up by its grip while arranging, and follows the finger or mouse until it is let go. */
  function dragStart(event: React.PointerEvent<HTMLElement>, id: string) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer already left */ }
    setDrag({ id, names: kept })
  }

  function dragMove(event: React.PointerEvent<HTMLElement>) {
    if (!drag) return
    const carried = shown.find((entry) => entry.id === drag.id)
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-item]')
    const over = row?.dataset.item
    if (!carried || !row || !over || over === drag.id) return
    const peers = group(carried)
    const from = peers.indexOf(carried)
    const to = peers.findIndex((entry) => entry.id === over)
    if (to < 0) return
    // It takes the other row's place once it is past that row's middle, so two rows of different heights do not trade back and forth.
    const box = row.getBoundingClientRect()
    const middle = box.top + box.height / 2
    if (to > from ? event.clientY < middle : event.clientY > middle) return
    const next = draggedOrder(drag.names, shown, drag.id, to)
    if (next !== drag.names) setDrag({ id: drag.id, names: next })
  }

  function dragEnd(commit: boolean) {
    if (!drag) return
    setDrag(undefined)
    if (commit && drag.names.join('\n') !== kept.join('\n')) onOrder?.(activeStore, drag.names)
  }

  const group = (item: Task) => shown.filter((entry) => entry.completed === item.completed)
  const aside = onOrder && items.length > 1
    ? arranging
      ? <button className="secondary" type="button" onClick={() => setArranging(false)}>done</button>
      : <Menu label="list" items={[
        { label: 'arrange', onSelect: () => setArranging(true) },
        // Turns the list over once; it is kept as flipped and nothing sorts it back (issue #72).
        { label: 'flip order', onSelect: () => onOrder?.(activeStore, flippedOrder(kept, items)) },
      ]} />
    : undefined

  return <>
    <header className="view-head"><h1>stores</h1></header>
    <div className="segmented store-tabs" role="tablist" aria-label="store">{storeOptions.map((store) => {
      const count = visibleStoreItems(tasks, store.value).filter((item) => !item.completed).length
      return <button role="tab" aria-selected={activeStore === store.value} className={activeStore === store.value ? 'selected' : ''} key={store.value} onClick={() => onStore(store.value)} type="button">{store.shortLabel.toLowerCase()}{count > 0 && <small>{count}</small>}</button>
    })}</div>
    <Card title={label} aside={aside}>
      <form className="add-line" onSubmit={submit}><input type="search" enterKeyHint="enter" aria-label={`search or add to ${label}`} value={title} onChange={(event) => { setTitle(event.target.value); setFound(undefined); setAdded(undefined) }} placeholder="search or add" /><button className="primary" type="submit" disabled={!title.trim()}>add</button></form>
      {found && <p className="note">already on the list</p>}
      {shown.length
        ? <ul className="rows store-rows">{shown.map((item) => {
          const peers = group(item)
          const at = peers.indexOf(item)
          const state = orderState(item)
          const press = pressDoes ? {
            onPointerDown: () => pressStart(item), onPointerUp: pressEnd, onPointerLeave: pressEnd, onPointerCancel: pressEnd,
            onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
          } : {}
          const line = [twoStep && state === 'ordered' ? 'ordered' : '', storesLine(item, activeStore)].filter(Boolean).join(' · ')
          return <li id={`store-item-${item.id}`} className={`row${item.completed ? ' is-done' : ''}${twoStep && state === 'ordered' ? ' is-ordered' : ''}${found === item.id ? ' is-found' : ''}${drag?.id === item.id ? ' is-carried' : ''}`} key={item.id} {...press} {...(arranging ? { 'data-item': item.id } : {})}>
            {arranging && <span className="row-grip" aria-hidden="true" title="drag"
              onPointerDown={(event) => dragStart(event, item.id)} onPointerMove={dragMove} onPointerUp={() => dragEnd(true)} onPointerCancel={() => dragEnd(false)}><Icon name="grip" size={18} /></span>}
            {twoStep
              ? <OrderToggle state={state} title={item.title} onTap={() => tap(item)} />
              : <Toggle done={item.completed} label={`${item.completed ? 'need again' : 'bought'} ${item.title}`} onToggle={() => { if (!releasedLong()) onToggle(item.id) }} />}
            <div className="row-main"><span className="row-title">{item.title}</span>{line && <small>{line}</small>}</div>
            {arranging && <>
              <button className="row-remove" type="button" aria-label={`move ${item.title} up`} title="up" disabled={at === 0} onClick={() => move(item.id, -1)}><Icon name="up" size={16} /></button>
              <button className="row-remove" type="button" aria-label={`move ${item.title} down`} title="down" disabled={at === peers.length - 1} onClick={() => move(item.id, 1)}><Icon name="down" size={16} /></button>
            </>}
            {onDelete && <button className="row-remove" type="button" aria-label={`remove ${item.title}`} title="remove" onClick={() => onDelete(item.id)}><Icon name="close" size={16} /></button>}
          </li>
        })}</ul>
        : <Empty>{items.length ? 'nothing found' : 'nothing on the list'}</Empty>}
    </Card>
    {pickedItem && onStoreToggle && <StorePicker item={pickedItem} onClose={() => setPicking(undefined)}
      onToggleStore={(store) => onStoreToggle(pickedItem.id, store)}
      onNeedAgain={onOrderState && itemStores(pickedItem).some(tracksOrders) && orderState(pickedItem) === 'ordered' ? () => onOrderState(pickedItem.id, 'needed') : undefined} />}
  </>
}
