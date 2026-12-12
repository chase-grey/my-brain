import { describe, expect, it } from 'vitest'
import { task } from './fixtures'
import { syncedFields } from '../settingsSync'
import {
  addedFirst, currentStore, draggedOrder, duplicateItems, flippedOrder, itemName, itemOnList, itemStores, movedOrder, nextOrderState, orderState, sameItem, searchItems, shopsFromHome, storeItem, storeOptions, storeOrders,
  tracksOrders, visibleStoreItems, withOrderState, withStoreOrder, withStoreToggled,
} from './shopping'
import { taskMetadata } from '../data/personalTaskSync'

const item = (title: string, extra: Parameters<typeof task>[0] = {}) => task({ id: title, title, storeType: 'grocery', ...extra })

describe('online items are ordered, then arrive (issue #41)', () => {
  it('ticks only the online list in two steps', () => {
    expect(storeOptions.filter((option) => tracksOrders(option.value)).map((option) => option.value)).toEqual(['online'])
  })

  it('goes needed, ordered, arrived on taps, and arriving clears ordered', () => {
    const box = item('Printer ink', { storeType: 'online' })
    expect(orderState(box)).toBe('needed')
    const ordered = withOrderState(box, nextOrderState(orderState(box)))
    expect(orderState(ordered)).toBe('ordered')
    expect(ordered.completed).toBe(false)
    const arrived = withOrderState(ordered, nextOrderState(orderState(ordered)))
    expect(orderState(arrived)).toBe('arrived')
    expect(arrived.completed).toBe(true)
    expect(arrived.ordered).toBeUndefined()
    // An arrival taken back (done today) is needed again, not ordered.
    expect(orderState({ ...arrived, completed: false })).toBe('needed')
  })

  it('goes back to needed from either step on a long press', () => {
    for (const state of ['ordered', 'arrived'] as const) {
      const reset = withOrderState(withOrderState(item('cable', { storeType: 'online' }), state), 'needed')
      expect(orderState(reset)).toBe('needed')
      expect(reset.completed).toBe(false)
      expect(reset.ordered).toBeUndefined()
    }
  })

  it('counts only an arrival as done: an ordered item stays on the list', () => {
    const ordered = item('cable', { storeType: 'online', ordered: true })
    const arrived = item('ink', { storeType: 'online', completed: true })
    expect(visibleStoreItems([ordered, arrived], 'online')).toEqual([ordered])
  })

  it('keeps ordered in the account record, so every device sees it', () => {
    const [meta] = taskMetadata([item('cable', { storeType: 'online', ordered: true })])
    expect(meta.ordered).toBe(true)
  })
})

describe('one of each thing on a list (issue #33)', () => {
  it('reads a name without its case, spaces, punctuation, accents or plural', () => {
    expect(itemName('  Fresh   Berries! ')).toBe('fresh berry')
    expect(itemName('Jalapeño')).toBe('jalapeno')
    for (const [one, two] of [['eggs', 'Egg'], ['tomatoes', 'tomato'], ['boxes', 'box'], ['peaches', 'peach'], ['cookies', 'cookie'], ['cheeses', 'cheese'], ['glasses', 'glass']]) {
      expect(itemName(one)).toBe(itemName(two))
    }
  })

  it('takes a slip of spelling for the same thing, and keeps different things apart', () => {
    for (const [one, two] of [['Milk', 'milk.'], ['green beans', 'Green  bean'], ['peanut butter', 'peanutbutter'], ['bananna', 'banana'], ['brocoli', 'broccoli'], ['yoghurt', 'yogurt'], ['lettuse', 'lettuce'], ['cheddar chese', 'cheddar cheeses'], ['worcestershire sauce', 'worchestershire sause']]) {
      expect(sameItem(one, two), `${one} / ${two}`).toBe(true)
    }
    for (const [one, two] of [['butter', 'batter'], ['pears', 'peas'], ['rice', 'dice'], ['pasta', 'paste'], ['white rice', 'white wine'], ['white bread', 'wheat bread'], ['milk', 'oat milk'], ['coffee', 'toffee']]) {
      expect(sameItem(one, two), `${one} / ${two}`).toBe(false)
    }
  })

  it('finds the item already on the list under another way of writing it', () => {
    const list = [item('Eggs'), item('Bananas')]
    expect(itemOnList(list, 'egg ')?.id).toBe('Eggs')
    expect(itemOnList(list, 'banana')?.id).toBe('Bananas')
    expect(itemOnList(list, 'bread')).toBeUndefined()
  })

  it('merges copies into one, still needed if any copy was', () => {
    const groups = duplicateItems([item('milk', { completed: true }), item('Milk.', { completed: false }), item('eggs'), item('bread'), item('bred ', { completed: true })])
    expect(groups.map(({ keep, drop }) => [keep.id, drop.map((entry) => entry.id)])).toEqual([['Milk.', ['milk']]])
    const both = duplicateItems([item('bananas', { completed: true }), item('banana', { completed: true })])
    expect(both.map(({ keep, drop }) => [keep.id, keep.completed, drop.map((entry) => entry.id)])).toEqual([['bananas', true, ['banana']]])
    // The copy on more stores is kept over one on fewer, so no list loses it.
    const wider = duplicateItems([item('tape'), item('Tape', { stores: ['grocery', 'hardware'] })])
    expect(wider[0].keep.id).toBe('Tape')
    expect(duplicateItems([item('milk'), item('eggs')])).toEqual([])
  })
})

describe('a store\'s list in the order of the store (issue #33)', () => {
  const list = [item('milk'), item('apples'), item('bread', { completed: true }), item('eggs'), item('carrots', { completed: true })]

  it('keeps what is still to buy first, each part in his order, with anything unplaced after in the order it came', () => {
    const order = ['carrot', 'egg', 'bread', 'apple']
    expect(visibleStoreItems(list, 'grocery', order).map((entry) => entry.id)).toEqual(['eggs', 'apples', 'milk', 'carrots', 'bread'])
    expect(visibleStoreItems(list, 'grocery').map((entry) => entry.id)).toEqual(['milk', 'apples', 'eggs', 'bread', 'carrots'])
  })

  it('moves an item a place among the ones like it, keeping the places of things not on the list now', () => {
    const shown = visibleStoreItems(list, 'grocery', ['flour'])
    const once = movedOrder(['flour'], shown, 'eggs', -1)
    expect(visibleStoreItems(list, 'grocery', once).map((entry) => entry.id)).toEqual(['milk', 'eggs', 'apples', 'bread', 'carrots'])
    expect(once).toContain('flour')
    const twice = movedOrder(once, visibleStoreItems(list, 'grocery', once), 'eggs', -1)
    expect(visibleStoreItems(list, 'grocery', twice).map((entry) => entry.id)).toEqual(['eggs', 'milk', 'apples', 'bread', 'carrots'])
    // A bought item moves among the bought; the top of a part goes no higher.
    const bought = movedOrder(twice, visibleStoreItems(list, 'grocery', twice), 'carrots', -1)
    expect(visibleStoreItems(list, 'grocery', bought).map((entry) => entry.id)).toEqual(['eggs', 'milk', 'apples', 'carrots', 'bread'])
    expect(movedOrder(twice, visibleStoreItems(list, 'grocery', twice), 'eggs', -1)).toBe(twice)
    // An item that comes back after being taken off returns to its place.
    expect(visibleStoreItems([...list, item('Flour')], 'grocery', once).map((entry) => entry.id)[0]).toBe('Flour')
  })

  it('carries an item to any place among the ones like it, as a drag leaves it (issue #72)', () => {
    const order = ['flour']
    const shown = visibleStoreItems(list, 'grocery', order)
    // milk, apples, eggs: eggs dragged to the top, then milk dragged to the bottom.
    const top = draggedOrder(order, shown, 'eggs', 0)
    expect(visibleStoreItems(list, 'grocery', top).map((entry) => entry.id)).toEqual(['eggs', 'milk', 'apples', 'bread', 'carrots'])
    expect(top).toContain('flour')
    const bottom = draggedOrder(top, visibleStoreItems(list, 'grocery', top), 'milk', 2)
    expect(visibleStoreItems(list, 'grocery', bottom).map((entry) => entry.id)).toEqual(['eggs', 'apples', 'milk', 'bread', 'carrots'])
    // A place past either end stops there, and dropping it where it was changes nothing.
    expect(draggedOrder(bottom, visibleStoreItems(list, 'grocery', bottom), 'milk', 9)).toBe(bottom)
    expect(draggedOrder(bottom, visibleStoreItems(list, 'grocery', bottom), 'nothing', 0)).toBe(bottom)
  })

  it('flips the list once, top to bottom, and it stays as flipped (issue #72)', () => {
    const order = ['egg', 'apple', 'milk', 'flour', 'bread', 'carrot']
    const flipped = flippedOrder(order, visibleStoreItems(list, 'grocery', order))
    expect(visibleStoreItems(list, 'grocery', flipped).map((entry) => entry.id)).toEqual(['milk', 'apples', 'eggs', 'carrots', 'bread'])
    expect(flipped).toContain('flour')
    // Flipped twice it is as it was.
    const back = flippedOrder(flipped, visibleStoreItems(list, 'grocery', flipped))
    expect(visibleStoreItems(list, 'grocery', back).map((entry) => entry.id)).toEqual(['eggs', 'apples', 'milk', 'bread', 'carrots'])
    // Nothing re-sorts it afterwards: a tick and its untick put the item back in the flipped place, and a new item still goes on top.
    const ticked = list.map((entry) => entry.id === 'apples' ? { ...entry, completed: true } : entry)
    expect(visibleStoreItems(ticked, 'grocery', flipped).map((entry) => entry.id)).toEqual(['milk', 'eggs', 'apples', 'carrots', 'bread'])
    expect(visibleStoreItems(list, 'grocery', flipped).map((entry) => entry.id)).toEqual(['milk', 'apples', 'eggs', 'carrots', 'bread'])
    expect(visibleStoreItems([...list, item('Butter')], 'grocery', addedFirst(flipped, 'Butter')).map((entry) => entry.id)).toEqual(['Butter', 'milk', 'apples', 'eggs', 'carrots', 'bread'])
  })

  it('keeps each store\'s order in one setting that rides to every device', () => {
    const kept = withStoreOrder(withStoreOrder('', 'grocery', ['egg', 'milk']), 'hardware', ['screw'])
    expect(storeOrders(kept)).toEqual({ grocery: ['egg', 'milk'], hardware: ['screw'] })
    expect(storeOrders('not json')).toEqual({})
    expect(storeOrders('{"nowhere":["x"],"grocery":["a",3]}')).toEqual({ grocery: ['a'] })
    expect(syncedFields).toContain('storeOrder')
  })

  it('searches by part of a name, however it was cased', () => {
    expect(searchItems(list, 'APP').map((entry) => entry.id)).toEqual(['apples'])
    expect(searchItems(list, ' ').map((entry) => entry.id)).toEqual(list.map((entry) => entry.id))
    expect(searchItems(list, 'carrots').map((entry) => entry.id)).toEqual(['carrots'])
    expect(searchItems(list, 'zzz')).toEqual([])
  })
})

describe('shopping lists', () => {
  it('puts an item tagged with several stores on each of their lists, as one thing to buy', () => {
    const screws = storeItem('wood screws', ['online', 'hardware'], 's')
    // Kept in the order the stores are shown, whatever order they were picked in.
    expect(itemStores(screws)).toEqual(['online', 'hardware'])
    expect(screws.storeType).toBe('online')
    expect(visibleStoreItems([screws], 'hardware')).toEqual([screws])
    expect(visibleStoreItems([screws], 'online')).toEqual([screws])
    expect(visibleStoreItems([screws], 'grocery')).toEqual([])
    // Bought once, it leaves them all.
    expect(visibleStoreItems([{ ...screws, completed: true }], 'hardware')).toEqual([])
  })

  it('puts it out unless every store it could come from is looked through from home', () => {
    expect(storeItem('screws', ['online', 'hardware'], 's')).toMatchObject({ place: ['out'] })
    expect(storeItem('lamp', ['online', 'marketplace'], 'l')).toMatchObject({ place: ['home'] })
    expect(storeItem('lamp', ['online', 'marketplace'], 'l')).not.toHaveProperty('energy')
  })

  it('keeps an item with one store as it always was', () => {
    const milk = storeItem('milk', 'grocery', 'm')
    expect(milk.stores).toBeUndefined()
    expect(itemStores(milk)).toEqual(['grocery'])
    expect(itemStores(task({ id: 'x' }))).toEqual([])
  })

  it('puts an item on another store\'s list and takes it off again, as one item (issue #74)', () => {
    const milk = storeItem('milk', 'grocery', 'm')
    const both = withStoreToggled(milk, 'online')
    expect(itemStores(both)).toEqual(['grocery', 'online'])
    expect(visibleStoreItems([both], 'online')).toEqual([both])
    expect(visibleStoreItems([both], 'grocery')).toEqual([both])
    // Taken off its first store, the next one becomes its store.
    const online = withStoreToggled(both, 'grocery')
    expect(online.storeType).toBe('online')
    expect(online.stores).toBeUndefined()
    expect(visibleStoreItems([online], 'grocery')).toEqual([])
    // The last list it is on stays.
    expect(withStoreToggled(online, 'online')).toBe(online)
    // It rides in the account record, so every device sees the change.
    const [meta] = taskMetadata([withStoreToggled(online, 'hardware')])
    expect(meta).toMatchObject({ storeType: 'online', stores: ['online', 'hardware'] })
  })

  it('keeps checked grocery staples visible so they can be unchecked later', () => {
    const milk = task({ id: 'milk', storeType: 'grocery', completed: true })
    expect(visibleStoreItems([milk], 'grocery')).toEqual([milk])
  })

  it.each(['online', 'hardware', 'thrift', 'marketplace', 'other'] as const)('removes bought %s items from the active list', (storeType) => {
    const item = task({ id: storeType, storeType, completed: true })
    expect(visibleStoreItems([item], storeType)).toEqual([])
  })

  it('shops online and marketplace from home, and drives to the rest', () => {
    expect(storeOptions.filter((store) => shopsFromHome(store.value)).map((store) => store.value)).toEqual(['online', 'marketplace'])
  })

  it('reads an item saved under a store\'s old name as the store it is now', () => {
    expect(currentStore('amazon')).toBe('online')
    expect(currentStore('general')).toBe('other')
    expect(currentStore('grocery')).toBe('grocery')
    expect(currentStore(undefined)).toBeUndefined()
    expect(storeOptions.map((store) => store.value)).not.toContain('amazon')
  })
})
