import { describe, expect, it } from 'vitest'
import { task } from './fixtures'
import { currentStore, itemStores, shopsFromHome, storeItem, storeOptions, visibleStoreItems } from './shopping'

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

  it('makes it an errand unless every store it could come from is looked through from home', () => {
    expect(storeItem('screws', ['online', 'hardware'], 's')).toMatchObject({ energy: 'errand', place: ['out'] })
    expect(storeItem('lamp', ['online', 'marketplace'], 'l')).toMatchObject({ energy: 'shallow', place: ['home'] })
  })

  it('keeps an item with one store as it always was', () => {
    const milk = storeItem('milk', 'grocery', 'm')
    expect(milk.stores).toBeUndefined()
    expect(itemStores(milk)).toEqual(['grocery'])
    expect(itemStores(task({ id: 'x' }))).toEqual([])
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
