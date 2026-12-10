/**
 * The quarterly: Chase's running list of what went well and what did not in how the AI that builds his apps works
 * with him. It is a file on the work pc, outside every app. He says "add it to the quarterly" to the chat as readily
 * as to a session at the desk, so a report can carry a note for it: a block of its own in the issue, which the fixer
 * (scripts/quarterly.mjs) writes into the list. workout-tracker's coach carries the same rules.
 */
export const quarterlyKinds = ['miss', 'went well'] as const
export type QuarterlyKind = typeof quarterlyKinds[number]

/** The patterns the list counts misses under, as its own table names them. */
export const quarterlyPatterns = ['Not looked at', 'Repeat ask', 'Silent call', 'One surface', 'Precedent ignored', 'Prompts and hand-offs', 'Unverified fact', 'No exit', 'Not live', 'Machine load'] as const

export type QuarterlyNote = { kind: QuarterlyKind; words: string; pattern?: string }

export const quarterlyWordsLimit = 1500

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** Whether these are his own words: found, as they stand, in something he typed or said in this chat. */
export function saidByUser(words: string, said: string[]): boolean {
  const wanted = plain(words)
  return wanted.length > 0 && said.some((message) => plain(message).includes(wanted))
}

/** The block the fixer reads. Its first line and the quoted lines under it are the whole format. */
export function quarterlyBlock({ kind, words, pattern }: QuarterlyNote): string {
  const named = kind === 'miss' && pattern ? `, pattern: ${pattern}` : ''
  return [`For the quarterly (${kind}${named}):`, ...words.trim().split(/\r?\n/).map((line) => `> ${line.trim()}`)].join('\n')
}

/** What is filed: the report, then the note. A note alone is a whole issue. */
export function withQuarterly(body: string, note?: QuarterlyNote): string {
  return [body.trim(), ...(note ? [quarterlyBlock(note)] : [])].filter(Boolean).join('\n\n')
}

/** Read from what the model passed. Throws in words the model can act on. */
export function readQuarterly(value: unknown, said: string[]): QuarterlyNote | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'object') throw new Error('quarterly must be an object with kind and words')
  const { kind, words, pattern } = value as Record<string, unknown>
  if (!quarterlyKinds.includes(kind as QuarterlyKind)) throw new Error(`quarterly.kind must be one of ${quarterlyKinds.join(', ')}`)
  if (typeof words !== 'string' || !words.trim()) throw new Error('quarterly.words is required')
  if (words.length > quarterlyWordsLimit) throw new Error(`quarterly.words is longer than ${quarterlyWordsLimit} characters`)
  // His words, not a summary of them: the list quotes him, and nothing the model made up may reach it.
  if (!saidByUser(words, said)) throw new Error('quarterly.words must be copied exactly from what the user said in this chat, not reworded')
  const named = quarterlyPatterns.find((name) => name.toLowerCase() === String(pattern ?? '').toLowerCase())
  return { kind: kind as QuarterlyKind, words: words.trim(), ...(named && kind === 'miss' ? { pattern: named } : {}) }
}

/** What the chat is told, in both apps' prompts. */
export const quarterlyRule = 'The user keeps a list they call the quarterly: what went well and what did not in how the AI that builds their apps works with them, read out at a review. It is not a screen, a view or anything else in any app, so it is never something to build or change. When they say to add something to the quarterly, call something a miss or poor judgement to be noted, or say something went well and should be noted, pass `quarterly` on report_issue: `words` is what they said, copied exactly; `kind` is miss or went well; `pattern`, for a miss, only when one plainly fits (Not looked at: a change never seen or tried working. Repeat ask: they had to ask again. Silent call: a product decision made without saying so. One surface: built or tested on one screen or device only. Precedent ignored: the app or a sibling app already had the answer. Prompts and hand-offs: they had to approve or run what could have been set up. Unverified fact: something passed on unchecked. No exit: something collects and nothing removes it. Not live: reported fixed while not deployed. Machine load: a heavy job run without regard for the machine). The fixer writes it into the list. Keep the quarterly out of `body`, which is only about the app; when there is nothing to fix and only something to note, leave `body` empty and name the app it is about. Never say you cannot add to the quarterly, and never ask what it is.'
