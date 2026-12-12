/**
 * The email a task was made from, kept on the task to read there: its body as rich text when the mailbox gave
 * one that survives cleaning, and as plain text always, with the message's id to open the thread in my mail.
 *
 * Mail html is never trusted. It is cut down to a few plain tags (paragraphs, lists, bold, italics, quotes and
 * links to web or mail addresses), with every attribute dropped but a link's address, and nothing that fetches
 * from an address: no image, style, frame or script. The same cleaning runs again when the note is drawn, since
 * the note rides to other devices in the account's log.
 */
export type TaskMailNote = { id: string; text: string; html?: string }

/** A cleaned email is a list of these: words, or one of the kept tags around more of them. */
export type MailNode = string | { tag: MailTag; href?: string; children: MailNode[] }

export const mailTags = ['p', 'br', 'hr', 'b', 'i', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'h1', 'h2', 'h3'] as const
export type MailTag = (typeof mailTags)[number]

/** The note rides in the account's log with the task, so it is kept to a size that log can carry. */
export const mailNoteTextLimit = 12_000
export const mailNoteHtmlLimit = 30_000

const empty = new Set<string>(['br', 'hr'])
/** Tags whose insides are dropped with them. */
const dropped = /<(script|style|head|title|template|noscript|iframe|object|svg|math|xml)\b[\s\S]*?<\/\1\s*>/gi
/** What mail writes that is kept as one of the plain tags. */
const renamed: Record<string, MailTag> = { strong: 'b', em: 'i', del: 's', strike: 's', h4: 'h3', h5: 'h3', h6: 'h3', div: 'p', tr: 'p', table: 'p', section: 'p', article: 'p', header: 'p', footer: 'p', center: 'p' }
const kept = new Set<string>(mailTags)

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£' }

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    }
    return named[code.toLowerCase()] ?? whole
  })
}

/** Only an address on the web or a mail address is kept on a link. */
export function safeHref(raw: string | undefined): string | undefined {
  const href = decode(raw ?? '').replace(/[\u0000-\u001f\s]+/g, '').trim()
  return /^(https?:\/\/|mailto:)/i.test(href) ? href : undefined
}

function hrefOf(attributes: string): string | undefined {
  const found = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes)
  return found ? safeHref(found[1] ?? found[2] ?? found[3]) : undefined
}

/** Words with nothing in them but spaces count as nothing. */
function hasWords(nodes: MailNode[]): boolean {
  return nodes.some((node) => typeof node === 'string' ? node.trim() !== '' : hasWords(node.children))
}

/** Mail html as the few plain tags kept. Anything else is dropped, keeping the words inside it. */
export function mailHtmlNodes(html: string): MailNode[] {
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(dropped, '')
  const root: { children: MailNode[] } = { children: [] }
  const stack: { tag?: MailTag; children: MailNode[] }[] = [root]
  const top = () => stack[stack.length - 1]
  const tokens = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<[!?][^>]*>|[^<]+|</g
  for (let match = tokens.exec(source); match; match = tokens.exec(source)) {
    const [whole, rawName, attributes = ''] = match
    if (!rawName) {
      if (whole.startsWith('<') && whole.length > 1) continue
      const words = stack.some((open) => open.tag === 'pre') ? decode(whole) : decode(whole).replace(/\s+/g, ' ')
      if (!words) continue
      const children = top().children
      const last = children[children.length - 1]
      if (typeof last === 'string') children[children.length - 1] = last + words
      else children.push(words)
      continue
    }
    const name = rawName.toLowerCase()
    const tag = (kept.has(name) ? name : renamed[name]) as MailTag | undefined
    // A table cell's words are kept apart from the next cell's.
    if (name === 'td' || name === 'th') { if (whole[1] === '/') top().children.push(' '); continue }
    if (!tag) continue
    if (whole[1] === '/') {
      const at = stack.map((open) => open.tag).lastIndexOf(tag)
      if (at > 0) stack.length = at
      continue
    }
    if (empty.has(tag)) { top().children.push({ tag, children: [] }); continue }
    // A paragraph is never inside a paragraph: mail nests divs deep, and each would add its own space.
    if (tag === 'p' && top().tag === 'p') stack.length -= 1
    const node = { tag, ...(tag === 'a' ? { href: hrefOf(attributes) } : {}), children: [] as MailNode[] }
    top().children.push(node)
    stack.push(node)
  }
  return tidy(root.children)
}

/** Drops empty tags and a link with no address left, keeping its words. */
function tidy(nodes: MailNode[]): MailNode[] {
  const out: MailNode[] = []
  for (const node of nodes) {
    if (typeof node === 'string') { out.push(node); continue }
    if (empty.has(node.tag)) { out.push(node); continue }
    const children = tidy(node.children)
    if (!hasWords(children)) continue
    if (node.tag === 'a' && !node.href) out.push(...children)
    else out.push({ tag: node.tag, ...(node.href ? { href: node.href } : {}), children })
  }
  return out
}

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function serialize(nodes: MailNode[]): string {
  return nodes.map((node) => {
    if (typeof node === 'string') return escapeText(node)
    if (empty.has(node.tag)) return `<${node.tag}>`
    const href = node.href ? ` href="${escapeText(node.href).replace(/"/g, '&quot;')}"` : ''
    return `<${node.tag}${href}>${serialize(node.children)}</${node.tag}>`
  }).join('')
}

/** The email's html cut down to the kept tags, or nothing when no words are left in it. */
export function cleanMailHtml(html: string): string | undefined {
  const nodes = mailHtmlNodes(html)
  return hasWords(nodes) ? serialize(nodes) : undefined
}

function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}\n…` : text
}

/**
 * The note for a task from the message the mail app handed over. Rich text when the mailbox gave html that cleans
 * to something and fits; otherwise the plain text alone.
 */
export function mailNote(id: string, text: string, html?: string): TaskMailNote {
  const clean = html ? cleanMailHtml(html) : undefined
  return { id, text: clip(text.trim(), mailNoteTextLimit), ...(clean && clean.length <= mailNoteHtmlLimit ? { html: clean } : {}) }
}

/** Where my mail opens on the whole thread of a message. */
export function mailThreadUrl(mailAppUrl: string, messageId: string): string {
  if (!mailAppUrl || !messageId) return ''
  return `${mailAppUrl.replace(/#.*$/, '')}#thread/${encodeURIComponent(messageId)}`
}
