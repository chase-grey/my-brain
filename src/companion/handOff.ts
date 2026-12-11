import type { CompanionAction } from './actions'

// The work chat has no shell, browser or web: its words can come from the phone, and a note it reads can carry words
// meant for it. So a job that needs one (a form submitted, a command run, code changed) is not done by the chat. It
// is handed to a Claude Code session on the work pc, which has all of them, and only on a card he approves: the chat
// ends its reply with the task, the app shows it, and nothing is started until `approve`. What the session came to
// comes back to the thread. The bridge's half is work/bridge/work-handoff.ps1.

export type HandOff = { title: string; prompt: string }

export const handOffTool = 'hand_off'
export const handOffTitleMax = 80
/** The bridge refuses a longer one, so a longer one is never offered. */
export const handOffPromptMax = 6000

/** What the work chat is told about what it cannot do itself. */
export const handOffRule = [
  'You have no shell, browser or web here, and that is never the answer. When what is asked needs one (a ticket or a form submitted, a command run, code changed, anything done in a browser or in Track), hand it to Claude Code on the work pc, which has all of them. End your reply with:',
  '<hand-off title="a few words naming the job">\nThe task, written as a prompt to that session. It sees nothing of this thread, so give it everything the user said that it needs, in their words where they gave any, and what done looks like.\n</hand-off>',
  'The app shows that as a card the user approves; the session then does it on the pc and what it came to arrives in this thread, so say in one line what you are handing over and never that it is done. Hand over on the first ask. Do not write a draft for the user to paste, do not tell them to open a terminal or do any of it at the pc, do not say you will try something you have no tool for, and do not ask for what the session can find out itself (an address, a form\'s fields). Before saying something cannot be found, search at least twice with different words. What earlier hand-offs came to is in 99 System/hand-offs/ in the vault.',
].join('\n')

const tag = /<hand-off\b([^>]*)>([\s\S]*?)<\/hand-off>/g
const titleOf = /title\s*=\s*"([^"]*)"/

/** The reply without its hand-offs, and what they asked for. One with no task, or one too long to send whole, is dropped. */
export function takeHandOffs(reply: string): { text: string; handOffs: HandOff[] } {
  const handOffs: HandOff[] = []
  const text = reply.replace(tag, (_whole, inside: string, body: string) => {
    const prompt = body.trim()
    const title = (titleOf.exec(inside)?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, handOffTitleMax) || firstWords(prompt)
    if (prompt && prompt.length <= handOffPromptMax) handOffs.push({ title, prompt })
    return ''
  })
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), handOffs }
}

function firstWords(prompt: string): string {
  return prompt.replace(/\s+/g, ' ').slice(0, 40).trim()
}

/** The card a hand-off waits on. Everything approving it needs rides on the card, so it can be answered after the app was closed. */
export function handOffAction(handOff: HandOff, id: string): CompanionAction {
  return {
    id, tool: handOffTool, weight: 'heavy', status: 'pending',
    title: `hand "${handOff.title}" to claude code on the work pc`,
    done: `handed "${handOff.title}" to claude code on the work pc`,
    fields: [{ label: 'job', value: handOff.title }, { label: 'prompt', value: handOff.prompt }],
  }
}

/** The hand-off a card was made from. */
export function handOffOf(action: Pick<CompanionAction, 'tool' | 'fields'>): HandOff | undefined {
  if (action.tool !== handOffTool) return undefined
  const field = (label: string) => action.fields?.find((item) => item.label === label)?.value ?? ''
  const handOff = { title: field('job'), prompt: field('prompt') }
  return handOff.title && handOff.prompt ? handOff : undefined
}

/** A reply as a turn's words and its cards. */
export function withHandOffs(reply: string, newId: () => string): { text: string; actions: CompanionAction[] } {
  const { text, handOffs } = takeHandOffs(reply)
  return { text, actions: handOffs.map((item) => handOffAction(item, newId())) }
}
