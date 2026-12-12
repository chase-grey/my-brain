import { useEffect, useState } from 'react'
import type { VaultStore } from '../companion/githubVault'
import { addMemory, forgetMemory, listMemories, memorySlug, memoryTypes, updateMemory, type Memory, type MemoryType } from '../companion/memory'
import { holdUpdates } from '../appUpdate'
import { useBack } from '../back'
import { Icon } from '../navIcons'
import { Card, Empty, Field, Menu, Segmented } from '../ui'

/**
 * Every memory the chat keeps (issue #79): browse, add, change and delete them by hand. Each change goes through
 * the same writes as the chat's save and forget, so the file and its line in the index move together.
 */

type Route = { screen: 'list' } | { screen: 'new' } | { screen: 'memory'; name: string }

const typeOptions = memoryTypes.map((value) => ({ value, label: value }))

function message(error: unknown): string {
  return error instanceof Error ? error.message.toLowerCase() : 'something went wrong'
}

// The last list read, so the screen opens on it while the vault is asked again.
let lastRead: { folder: string; memories: Memory[] } | undefined

export function MemoryList({ memories, error, onOpen, onNew }: { memories?: Memory[]; error?: string; onOpen: (name: string) => void; onNew: () => void }) {
  return <>
    <header className="view-head"><h1>memories</h1>{error && memories && <span className="row-meta">not synced</span>}<button className="icon-button" type="button" aria-label="new memory" title="new memory" onClick={onNew}><Icon name="plus" /></button></header>
    <Card>
      {memories?.length
        ? <ul className="rows">{memories.map((memory) => <li className="row" key={memory.name}>
          <button className="row-main" type="button" aria-label={`open memory ${memory.name}`} onClick={() => onOpen(memory.name)}><span className="row-title">{memory.name.replace(/-/g, ' ')}</span>{memory.description && <small>{memory.description}</small>}</button>
          <span className="row-meta">{memory.type}</span>
        </li>)}</ul>
        : <Empty>{error && !memories ? error : memories ? 'no memories yet' : 'loading'}</Empty>}
    </Card>
  </>
}

export function MemoryForm({ memory, onSave, onDelete, onBack }: { memory?: Memory; onSave: (input: Memory) => Promise<void>; onDelete?: () => Promise<void>; onBack: () => void }) {
  const [name, setName] = useState(memory?.name ?? '')
  const [description, setDescription] = useState(memory?.description ?? '')
  const [type, setType] = useState<MemoryType>(memory?.type ?? 'user')
  const [content, setContent] = useState(memory?.content ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const changed = !memory || name !== memory.name || description !== memory.description || type !== memory.type || content !== memory.content
  // A reload would lose what is typed and not yet saved.
  useEffect(() => (changed && (name.trim() || content.trim()) ? holdUpdates() : undefined), [changed && Boolean(name.trim() || content.trim())])

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setSaving(true)
    setError(undefined)
    try {
      await onSave({ name: memorySlug(name), description: description.trim(), type, content })
    } catch (failure) {
      setError(message(failure))
      setSaving(false)
    }
  }

  async function remove(): Promise<void> {
    if (!onDelete || !memory) return
    if (!confirm(`delete ${memory.name.replace(/-/g, ' ')}?`)) return
    setSaving(true)
    setError(undefined)
    try {
      await onDelete()
    } catch (failure) {
      setError(message(failure))
      setSaving(false)
    }
  }

  return <>
    <header className="view-head"><button className="icon-button" type="button" aria-label="back to memories" onClick={onBack}><Icon name="back" /></button><h1>{memory ? memory.name.replace(/-/g, ' ') : 'new memory'}</h1>{onDelete && <Menu items={[{ label: 'delete memory', onSelect: () => void remove() }]} />}</header>
    <Card>
      <form className="stack" onSubmit={(event) => void save(event)}>
        <Field label="name"><input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
        <Field label="description"><input value={description} onChange={(event) => setDescription(event.target.value)} required /></Field>
        <Segmented label="type" options={typeOptions} value={type} onChange={setType} />
        <Field label="content"><textarea className="memory-content" value={content} onChange={(event) => setContent(event.target.value)} required /></Field>
        {error && <p className="empty">{error}</p>}
        <div className="actions"><button className="primary" type="submit" disabled={saving || !changed || !memorySlug(name) || !description.trim() || !content.trim()}>save</button><button className="secondary" type="button" onClick={onBack}>cancel</button></div>
      </form>
    </Card>
  </>
}

export function MemoriesView({ vault, folder, start, onStarted, onSettings }: { vault?: VaultStore; folder: string; /** A memory to open, from a receipt in the chat. */ start?: string; onStarted?: () => void; onSettings: () => void }) {
  const [route, setRoute] = useState<Route>(() => start ? { screen: 'memory', name: start } : { screen: 'list' })
  const [memories, setMemories] = useState<Memory[] | undefined>(() => lastRead?.folder === folder ? lastRead.memories : undefined)
  const [error, setError] = useState<string>()
  const [read, setRead] = useState(0)
  // A memory the chat has only just saved is not in the list from before, so "not found" waits on the vault's answer.
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    if (!start) return
    setRoute({ screen: 'memory', name: start })
    onStarted?.()
  }, [start])

  useEffect(() => {
    if (!vault) return
    let live = true
    listMemories(vault, folder).then((list) => {
      lastRead = { folder, memories: list }
      if (live) { setMemories(list); setError(undefined); setFresh(true) }
    }, (failure: unknown) => { if (live) { setError(message(failure)); setFresh(true) } })
    return () => { live = false }
  }, [vault, folder, read])

  // Back from a memory goes to the list (issue #80).
  useBack(route.screen === 'list' ? undefined : route.screen === 'memory' ? route.name : 'new', () => setRoute({ screen: 'list' }))

  if (!vault) return <>
    <header className="view-head"><h1>memories</h1></header>
    <Empty>no vault · <button className="link" type="button" onClick={onSettings}>add one in settings</button></Empty>
  </>

  const done = () => { setRoute({ screen: 'list' }); setRead((value) => value + 1) }

  if (route.screen === 'new') return <MemoryForm key="new" onBack={() => setRoute({ screen: 'list' })} onSave={async (input) => { await addMemory(vault, folder, input); done() }} />
  if (route.screen === 'memory') {
    const memory = memories?.find((item) => item.name === route.name)
    if (!memory) return <>
      <header className="view-head"><button className="icon-button" type="button" aria-label="back to memories" onClick={() => setRoute({ screen: 'list' })}><Icon name="back" /></button><h1>{route.name.replace(/-/g, ' ')}</h1></header>
      <Empty>{error ?? (fresh ? 'not found' : 'loading')}</Empty>
    </>
    return <MemoryForm key={memory.name} memory={memory} onBack={() => setRoute({ screen: 'list' })}
      onSave={async (input) => { await updateMemory(vault, folder, memory.name, input); done() }}
      onDelete={async () => { await forgetMemory(vault, folder, memory.name); done() }} />
  }
  return <MemoryList memories={memories} error={error} onOpen={(name) => setRoute({ screen: 'memory', name })} onNew={() => setRoute({ screen: 'new' })} />
}
