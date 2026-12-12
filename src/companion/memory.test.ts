import { describe, expect, it, vi } from 'vitest'
import { GitHubError, type VaultStore } from './githubVault'
import { addMemory, forgetMemory, indexEntries, listMemories, memorySlug, parseMemoryFile, readMemoryIndex, removeIndexLine, renderMemoryFile, saveMemory, updateMemory, upsertIndexLine, validateMemoryName } from './memory'

function fakeVault(files: Record<string, string>): VaultStore & { files: Record<string, string> } {
  return {
    files,
    listNotes: vi.fn(async () => Object.keys(files).map((path) => ({ path, sha: path }))),
    readNote: vi.fn(async (path: string) => {
      if (!(path in files)) throw new GitHubError(404, '')
      return { content: files[path], sha: path }
    }),
    writeNote: vi.fn(async (path: string, content: string) => {
      files[path] = content
      return { sha: path }
    }),
    appendNote: vi.fn(async () => ({ sha: 'x' })),
    deleteNote: vi.fn(async (path: string) => {
      if (!(path in files)) throw new Error(`no note at ${path}`)
      delete files[path]
    }),
  }
}

describe('memory files', () => {
  it('renders one fact per file with frontmatter', () => {
    expect(renderMemoryFile({ name: 'morning-routine', description: 'gym before 7, then coffee: no meetings', content: 'Chase trains at 6.\n' })).toBe(
      '---\nname: morning-routine\ndescription: "gym before 7, then coffee: no meetings"\nmetadata:\n  type: user\n---\n\nChase trains at 6.\n',
    )
  })

  it('rejects names that are not kebab-case slugs', () => {
    expect(validateMemoryName(' coffee-order ')).toBe('coffee-order')
    expect(() => validateMemoryName('Coffee Order')).toThrow('kebab-case')
    expect(() => validateMemoryName('../etc')).toThrow('kebab-case')
  })

  it('upserts and removes index lines by file name', () => {
    const index = upsertIndexLine('', 'coffee-order', 'flat white, oat milk')
    expect(index).toBe('- [coffee order](coffee-order.md) — flat white, oat milk\n')
    const updated = upsertIndexLine(upsertIndexLine(index, 'gym', 'mornings'), 'coffee-order', 'now black coffee')
    expect(updated.split('\n').filter(Boolean)).toEqual(['- [coffee order](coffee-order.md) — now black coffee', '- [gym](gym.md) — mornings'])
    expect(removeIndexLine(updated, 'coffee-order')).toBe('- [gym](gym.md) — mornings\n')
    expect(removeIndexLine('- [gym](gym.md) — mornings\n', 'gym')).toBe('')
  })

  it('strips comments and headings when listing entries for the prompt', () => {
    expect(indexEntries('<!-- one line per memory -->\n# memory\n\n- [gym](gym.md) — mornings\n')).toEqual(['- [gym](gym.md) — mornings'])
  })
})

describe('memory in the vault', () => {
  it('treats a missing index as empty but surfaces other errors', async () => {
    const vault = fakeVault({})
    await expect(readMemoryIndex(vault, 'memory')).resolves.toBe('')
    vault.readNote = vi.fn(async () => { throw new GitHubError(401, '') })
    await expect(readMemoryIndex(vault, 'memory')).rejects.toBeInstanceOf(GitHubError)
  })

  it('saves a memory file and its index line, then forgets both', async () => {
    const vault = fakeVault({ 'memory/MEMORY.md': '- [gym](gym.md) — mornings\n', 'memory/gym.md': '---\nname: gym\n---\nMornings.\n' })
    await expect(saveMemory(vault, 'memory', { name: 'coffee-order', description: 'black', content: 'No milk.', type: 'user' })).resolves.toEqual({ path: 'memory/coffee-order.md' })
    expect(vault.files['memory/coffee-order.md']).toContain('name: coffee-order')
    expect(vault.files['memory/MEMORY.md']).toBe('- [gym](gym.md) — mornings\n- [coffee order](coffee-order.md) — black\n')

    await forgetMemory(vault, 'memory', 'gym')
    expect(vault.files['memory/MEMORY.md']).toBe('- [coffee order](coffee-order.md) — black\n')
    await expect(forgetMemory(vault, 'memory', 'gym')).rejects.toThrow('no note at memory/gym.md')
  })
})

// Issue #79: the memories screen reads every memory and changes them the way the chat's save and forget do.
describe('memories by hand', () => {
  it('reads back a file it wrote', () => {
    const input = { name: 'coffee-order', description: 'gym before 7, then coffee: no meetings', content: 'Chase trains at 6.\nThen coffee.', type: 'feedback' as const }
    expect(parseMemoryFile('coffee-order', renderMemoryFile(input))).toEqual(input)
    expect(parseMemoryFile('loose', 'just words\n')).toEqual({ name: 'loose', description: '', type: 'user', content: 'just words' })
  })

  it('makes a typed name into a file name', () => {
    expect(memorySlug('  Coffee Order! ')).toBe('coffee-order')
    expect(validateMemoryName(memorySlug('Morning   routine'))).toBe('morning-routine')
  })

  it('lists the memory files in the folder, not the index or anything deeper, with the index filling a missing description', async () => {
    const vault = fakeVault({
      'memory/MEMORY.md': '- [gym](gym.md) — mornings\n',
      'memory/gym.md': 'Mornings.\n',
      'memory/coffee-order.md': renderMemoryFile({ name: 'coffee-order', description: 'black', content: 'No milk.', type: 'user' }),
      'memory/old/thing.md': 'x',
      'notes/gym.md': 'not a memory',
    })
    expect(await listMemories(vault, 'memory')).toEqual([
      { name: 'coffee-order', description: 'black', type: 'user', content: 'No milk.' },
      { name: 'gym', description: 'mornings', type: 'user', content: 'Mornings.' },
    ])
  })

  it('edits a memory in place and moves it with its index line when renamed', async () => {
    const vault = fakeVault({ 'memory/MEMORY.md': '# memory\n- [gym](gym.md) — mornings\n- [tea](tea.md) — green\n', 'memory/gym.md': 'Mornings.\n', 'memory/tea.md': 'Green.\n' })
    await updateMemory(vault, 'memory', 'gym', { name: 'gym', description: 'evenings now', content: 'Evenings.', type: 'project' })
    expect(parseMemoryFile('gym', vault.files['memory/gym.md'])).toEqual({ name: 'gym', description: 'evenings now', type: 'project', content: 'Evenings.' })
    expect(vault.files['memory/MEMORY.md']).toBe('# memory\n- [gym](gym.md) — evenings now\n- [tea](tea.md) — green\n')

    await expect(updateMemory(vault, 'memory', 'gym', { name: 'tea', description: 'x', content: 'y' })).rejects.toThrow('already a memory named tea')
    expect(vault.files['memory/tea.md']).toBe('Green.\n')

    await expect(updateMemory(vault, 'memory', 'gym', { name: 'workouts', description: 'evenings', content: 'Evenings.', type: 'user' })).resolves.toEqual({ path: 'memory/workouts.md' })
    expect(vault.files['memory/gym.md']).toBeUndefined()
    expect(vault.files['memory/workouts.md']).toContain('name: workouts')
    expect(vault.files['memory/MEMORY.md']).toBe('# memory\n- [tea](tea.md) — green\n- [workouts](workouts.md) — evenings\n')
  })

  it('adds a memory and its index line, never over one already there', async () => {
    const vault = fakeVault({ 'memory/gym.md': 'Mornings.\n' })
    await addMemory(vault, 'memory', { name: 'tea', description: 'green', content: 'Green tea.', type: 'reference' })
    expect(vault.files['memory/MEMORY.md']).toBe('- [tea](tea.md) — green\n')
    expect(parseMemoryFile('tea', vault.files['memory/tea.md']).type).toBe('reference')
    await expect(addMemory(vault, 'memory', { name: 'gym', description: 'x', content: 'y' })).rejects.toThrow('already a memory named gym')
    expect(vault.files['memory/gym.md']).toBe('Mornings.\n')
  })
})
