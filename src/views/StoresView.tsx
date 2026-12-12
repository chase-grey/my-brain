import { useEffect, useState } from 'react'
import { itemOnList, movedOrder, searchItems, storeItem, storeLabel, storeOptions, storeOrders, storesLine, visibleStoreItems } from '../domain/shopping'
import type { StoreType, Task } from '../domain/types'
import { newId } from '../format'
import { Icon } from '../navIcons'
import { Card, Empty, Menu, Toggle } from '../ui'

export function StoresView({ activeStore, tasks, order = '', onStore, onToggle, onAdd, onDelete, onOrder }: {
  activeStore: StoreType
  tasks: Task[]
  /** The order each store's list is kept in, as settings hold it (`storeOrder`). */
  order?: string
  onStore: (store: StoreType) => void
  onToggle: (id: string) => void
  onAdd: (task: Task) => void
  onDelete?: (id: string) => void
  onOrder?: (store: StoreType, names: string[]) => void
}) {
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [arranging, setArranging] = useState(false)
  /** The item a duplicate pointed to, lit until the next thing is typed. */
  const [found, setFound] = useState<string>()
  const names = storeOrders(order)[activeStore] ?? []
  const items = visibleStoreItems(tasks, activeStore, names)
  const shown = searchItems(items, query)
  const label = storeLabel(activeStore).toLowerCase()

  useEffect(() => { setFound(undefined); setArranging(false) }, [activeStore])
  useEffect(() => {
    if (found) document.getElementById(`store-item-${found}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [found])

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
      setFound(there.id)
      return
    }
    setFound(undefined)
    onAdd(storeItem(cleanTitle, activeStore, newId('item')))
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
      <form className="add-line" onSubmit={submit}><input aria-label={`add to ${label}`} value={title} onChange={(event) => { setTitle(event.target.value); setFound(undefined) }} placeholder="add an item" /><button className="primary" type="submit" disabled={!title.trim()}>add</button></form>
      {found && <p className="note">already on the list</p>}
      {items.length > 0 && <input className="notes-search store-search" type="search" aria-label={`search ${label}`} placeholder="search" value={query} onChange={(event) => setQuery(event.target.value)} />}
      {shown.length
        ? <ul className="rows">{shown.map((item) => {
          const peers = group(item)
          const at = peers.indexOf(item)
          return <li id={`store-item-${item.id}`} className={`row${item.completed ? ' is-done' : ''}${found === item.id ? ' is-found' : ''}`} key={item.id}>
            <Toggle done={item.completed} label={`${item.completed ? 'need again' : 'bought'} ${item.title}`} onToggle={() => onToggle(item.id)} />
            <div className="row-main"><span className="row-title">{item.title}</span>{storesLine(item, activeStore) && <small>{storesLine(item, activeStore)}</small>}</div>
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
