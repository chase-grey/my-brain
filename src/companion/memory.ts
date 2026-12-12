import type { Domain } from '../domain/types'
import { GitHubError, type VaultStore } from './githubVault'

// One durable fact per file under the memory folder, plus MEMORY.md as the index the prompt loads.
// Same shape Claude Code uses for its own memory, so the work side (Claude Code on the bridge) reads it natively.
export const memoryFolders: Record<Domain, string> = { personal: 'memory', work: '99 System/Memory' }
export const memoryTypes = ['user', 'feedback', 'project', 'reference'] as const
export type MemoryType = (typeof memoryTypes)[number]

export type MemoryInput = { name: string; description: string; content: string; type?: MemoryType }

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function memoryIndexPath(folder: string): string {
  return `${folder}/MEMORY.md`
}

export function memoryFilePath(folder: string, name: string): string {
  return `${folder}/${name}.md`
}

export function validateMemoryName(name: string): string {
  const slug = name.trim()
  if (!slugPattern.test(slug) || slug.length > 64) throw new Error('name must be a short kebab-case slug like morning-routine')
  return slug
}

/** A name typed by hand made into a file name: "Coffee Order" is coffee-order. */
export function memorySlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '')
}

export function renderMemoryFile({ name, description, content, type = 'user' }: MemoryInput): string {
  const lines = ['---', `name: ${name}`, `description: ${yamlString(description)}`, 'metadata:', `  type: ${type}`, '---', '', content.trim(), '']
  return lines.join('\n')
}

function yamlString(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return /[:#\[\]{}&*!|>'"%@`,]|^\s|\s$/.test(flat) ? JSON.stringify(flat) : flat
}

function indexLine(name: string, description: string): string {
  return `- [${name.replace(/-/g, ' ')}](${name}.md) — ${description.replace(/\s+/g, ' ').trim()}`
}

function isEntryFor(line: string, name: string): boolean {
  return line.includes(`](${name}.md)`)
}

export function upsertIndexLine(index: string, name: string, description: string): string {
  const lines = index.split(/\r?\n/)
  const line = indexLine(name, description)
  const at = lines.findIndex((existing) => isEntryFor(existing, name))
  if (at >= 0) lines[at] = line
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
  if (at < 0) lines.push(line)
  return `${lines.join('\n')}\n`
}

export function removeIndexLine(index: string, name: string): string {
  const kept = index.split(/\r?\n/).filter((line) => !isEntryFor(line, name))
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop()
  return kept.length ? `${kept.join('\n')}\n` : ''
}

/** The index as the prompt should see it: entry lines only, comments and headings stripped. */
export function indexEntries(index: string): string[] {
  return index
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
}

export async function readMemoryIndex(vault: VaultStore, folder: string): Promise<string> {
  try {
    return (await vault.readNote(memoryIndexPath(folder))).content
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return ''
    throw error
  }
}

export async function saveMemory(vault: VaultStore, folder: string, input: MemoryInput): Promise<{ path: string }> {
  const name = validateMemoryName(input.name)
  const path = memoryFilePath(folder, name)
  await vault.writeNote(path, renderMemoryFile({ ...input, name }))
  const index = await readMemoryIndex(vault, folder)
  await vault.writeNote(memoryIndexPath(folder), upsertIndexLine(index, name, input.description))
  return { path }
}

export type Memory = { name: string; description: string; type: MemoryType; content: string }

function yamlValue(raw: string): string {
  const value = raw.trim()
  if (value.startsWith('"')) {
    try {
      return String(JSON.parse(value))
    } catch {
      return value.slice(1, value.endsWith('"') ? -1 : undefined)
    }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length > 1) return value.slice(1, -1).replace(/''/g, "'")
  return value
}

/** One memory file read back: its frontmatter and the words under it. A file with none is all content. */
export function parseMemoryFile(fileName: string, text: string): Memory {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const memory: Memory = { name: fileName, description: '', type: 'user', content: '' }
  if (lines[0]?.trim() !== '---') return { ...memory, content: text.trim() }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (end < 0) return { ...memory, content: text.trim() }
  for (const line of lines.slice(1, end)) {
    const match = /^(\s*)([A-Za-z_]+):\s*(.*)$/.exec(line)
    if (!match) continue
    const [, indent, key, value] = match
    if (!indent && key === 'description') memory.description = yamlValue(value)
    if (key === 'type' && memoryTypes.includes(yamlValue(value) as MemoryType)) memory.type = yamlValue(value) as MemoryType
  }
  memory.content = lines.slice(end + 1).join('\n').trim()
  return memory
}

/** The name a memory file goes by: its file name under the folder, or nothing for the index and anything deeper. */
function memoryNameAt(folder: string, path: string): string | undefined {
  if (!path.startsWith(`${folder}/`) || !path.endsWith('.md')) return undefined
  const rest = path.slice(folder.length + 1, -3)
  return rest && !rest.includes('/') && rest !== 'MEMORY' ? rest : undefined
}

/** Every memory in the folder, by name. A description missing from a file is taken from its index line. */
export async function listMemories(vault: VaultStore, folder: string): Promise<Memory[]> {
  const names = (await vault.listNotes()).map((note) => memoryNameAt(folder, note.path)).filter((name): name is string => Boolean(name))
  const [index, files] = await Promise.all([
    readMemoryIndex(vault, folder),
    Promise.all(names.map(async (name) => parseMemoryFile(name, (await vault.readNote(memoryFilePath(folder, name))).content))),
  ])
  return files.map((memory) => memory.description ? memory : { ...memory, description: indexDescription(index, memory.name) ?? '' })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** What the index says a memory is about. */
export function indexDescription(index: string, name: string): string | undefined {
  const line = index.split(/\r?\n/).find((entry) => isEntryFor(entry, name))
  const dash = line?.indexOf(' — ') ?? -1
  return dash >= 0 ? line!.slice(dash + 3).trim() : undefined
}

/**
 * A memory changed by hand (issue #79), kept the way the chat's save and forget keep it: the file written and its index line
 * replaced. A new name moves the file and its line, and never writes over another memory.
 */
export async function updateMemory(vault: VaultStore, folder: string, oldName: string, input: MemoryInput): Promise<{ path: string }> {
  const was = validateMemoryName(oldName)
  const name = validateMemoryName(input.name)
  if (name === was) return saveMemory(vault, folder, input)
  const path = memoryFilePath(folder, name)
  if ((await vault.listNotes()).some((note) => note.path === path)) throw new Error(`there is already a memory named ${name}`)
  await vault.writeNote(path, renderMemoryFile({ ...input, name }))
  await vault.deleteNote(memoryFilePath(folder, was))
  const index = await readMemoryIndex(vault, folder)
  await vault.writeNote(memoryIndexPath(folder), upsertIndexLine(removeIndexLine(index, was), name, input.description))
  return { path }
}

/** A memory added by hand: as the chat's save, but never over one already there. */
export async function addMemory(vault: VaultStore, folder: string, input: MemoryInput): Promise<{ path: string }> {
  const name = validateMemoryName(input.name)
  if ((await vault.listNotes()).some((note) => note.path === memoryFilePath(folder, name))) throw new Error(`there is already a memory named ${name}`)
  return saveMemory(vault, folder, { ...input, name })
}

export async function forgetMemory(vault: VaultStore, folder: string, rawName: string): Promise<{ path: string }> {
  const name = validateMemoryName(rawName)
  const path = memoryFilePath(folder, name)
  await vault.deleteNote(path)
  const index = await readMemoryIndex(vault, folder)
  await vault.writeNote(memoryIndexPath(folder), removeIndexLine(index, name))
  return { path }
}
