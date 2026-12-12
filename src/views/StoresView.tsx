import { useEffect, useRef, useState } from 'react'
import {
  itemOnList, movedOrder, nextOrderState, orderState, searchItems, storeItem, storeLabel, storeOptions, storeOrders, storesLine, tracksOrders, visibleStoreItems,
  type OrderState,
} from '../domain/shopping'
import type { StoreType, Task } from '../domain/types'
import { newId } from '../format'
import { Icon } from '../navIcons'
import { useHeldPlace } from '../scrollPlace'
import { Card, Empty, Menu, Toggle } from '../ui'

/** What the list shows, as one string that changes whenever a row comes, goes, moves or is ticked. */
export function placeKey(store: StoreType, shown: Task[]): string {
  return `${store}|${shown.map((item) => `${item.id}${item.completed ? '+' : ''}${item.ordered ? '~' : ''}`).join(',')}`
}

/** How long a press is held before it clears an online item back to needed. */
export const longPressMs = 550

/** The check on an online item: empty while needed, a parcel once ordered, filled once it arrived. */
export function OrderToggle({ state, title, onTap }: { state: OrderState; title: string; onTap: () => void }) {
  const [ticked, setTicked] = useState(false)
  const label = state === 'needed' ? `ordered ${title}` : state === 'ordered' ? `arrived ${title}` : `need again ${title}`
  return <button className={`toggle is-${state}${state === 'arrived' && ticked ? ' is-ticked' : ''}`} type="button" aria-pressed={state === 'arrived' ? true : state === 'ordered' ? 'mixed' : false} aria-label={label}
    onClick={() => { setTicked(state === 'ordered'); onTap() }}>
    <span>{state === 'ordered' && <Icon name="box" size={14} />}{state === 'arrived' && <Icon name="check" size={14} />}</span>
  </button>
}

export function StoresView({ activeStore, tasks, order = '', onStore, onToggle, onOrderState, onAdd, onDelete, onOrder }: {
  activeStore: StoreType
  tasks: Task[]
  /** The order each store's list is kept in, as settings hold it (`storeOrder`). */
  order?: string
  onStore: (store: StoreType) => void
  onToggle: (id: string) => void
  /** Moves an online item to needed, ordered or arrived. Without it the online list ticks like any other. */
  onOrderState?: (id: string, state: OrderState) => void
  onAdd: (task: Task) => void
  onDelete?: (id: string) => void
  onOrder?: (store: StoreType, names: string[]) => void
}) {
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [arranging, setArranging] = useState(false)
  /** The item a duplicate pointed to, lit until the next thing is typed. */
  const [found, setFound] = useState<string>()
  /** The item just added, brought into view once it is drawn. */
  const [added, setAdded] = useState<string>()
  const names = storeOrders(order)[activeStore] ?? []
  const items = visibleStoreItems(tasks, activeStore, names)
  const shown = searchItems(items, query)
  const label = storeLabel(activeStore).toLowerCase()
  const twoStep = Boolean(onOrderState) && tracksOrders(activeStore)
  /** The press being held on a row, and whether the last one was long, so its release is not also a tap. */
  const pressTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pressedLong = useRef(false)
  useEffect(() => () => clearTimeout(pressTimer.current), [])

  function pressStart(item: Task) {
    if (!twoStep) return
    clearTimeout(pressTimer.current)
    pressedLong.current = false
    pressTimer.current = setTimeout(() => {
      pressedLong.current = true
      if (orderState(item) !== 'needed') onOrderState?.(item.id, 'needed')
    }, longPressMs)
  }

  function pressEnd() {
    clearTimeout(pressTimer.current)
  }

  function tap(item: Task) {
    // The release of a long press is not a tap.
    if (pressedLong.current) {
      pressedLong.current = false
      return
    }
    onOrderState?.(item.id, nextOrderState(orderState(item)))
  }

  useEffect(() => { setFound(undefined); setAdded(undefined); setArranging(false) }, [activeStore])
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
      setQuery('')
      setAdded(undefined)
      setFound(there.id)
      return
    }
    setFound(undefined)
    const item = storeItem(cleanTitle, activeStore, newId('item'))
    // A search that would hide it is cleared, so the new item is there to be seen.
    if (searchItems([item], query).length === 0) setQuery('')
    setAdded(item.id)
    onAdd(item)
  }

  function move(id: string, by: -1 | 1) {
    onOrder?.(activeStore, movedOrder(names, shown, id, by))
  }

  const group = (item: Task) => shown.filter((entry) => entry.completed === item.completed)
  const aside = onOrder && items.length > 1
    ? arranging
      ? <button className="secondary" type="button" onClick={() => setArranging(false)}>done</button>
      : <Menu label="list" items={[{ label: 'arrange', onSelect: () => setArranging(true) }]} />
    : undefined

  return <>
    <header className="view-head"><h1>stores</h1></header>
    <div className="segmented store-tabs" role="tablist" aria-label="store">{storeOptions.map((store) => {
      const count = visibleStoreItems(tasks, store.value).filter((item) => !item.completed).length
      return <button role="tab" aria-selected={activeStore === store.value} className={activeStore === store.value ? 'selected' : ''} key={store.value} onClick={() => onStore(store.value)} type="button">{store.shortLabel.toLowerCase()}{count > 0 && <small>{count}</small>}</button>
    })}</div>
    <Card title={label} aside={aside}>
      <form className="add-line" onSubmit={submit}><input aria-label={`add to ${label}`} value={title} onChange={(event) => { setTitle(event.target.value); setFound(undefined); setAdded(undefined) }} placeholder="add an item" /><button className="primary" type="submit" disabled={!title.trim()}>add</button></form>
      {found && <p className="note">already on the list</p>}
      {items.length > 0 && <input className="notes-search store-search" type="search" aria-label={`search ${label}`} placeholder="search" value={query} onChange={(event) => setQuery(event.target.value)} />}
      {shown.length
        ? <ul className="rows store-rows">{shown.map((item) => {
          const peers = group(item)
          const at = peers.indexOf(item)
          const state = orderState(item)
          const press = twoStep ? {
            onPointerDown: () => pressStart(item), onPointerUp: pressEnd, onPointerLeave: pressEnd, onPointerCancel: pressEnd,
            onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
          } : {}
          const line = [twoStep && state === 'ordered' ? 'ordered' : '', storesLine(item, activeStore)].filter(Boolean).join(' · ')
          return <li id={`store-item-${item.id}`} className={`row${item.completed ? ' is-done' : ''}${twoStep && state === 'ordered' ? ' is-ordered' : ''}${found === item.id ? ' is-found' : ''}`} key={item.id} {...press}>
            {twoStep
              ? <OrderToggle state={state} title={item.title} onTap={() => tap(item)} />
              : <Toggle done={item.completed} label={`${item.completed ? 'need again' : 'bought'} ${item.title}`} onToggle={() => onToggle(item.id)} />}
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
  </>
}
