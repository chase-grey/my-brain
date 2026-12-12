import { Children, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AssistantRuntimeProvider, ComposerPrimitive, MessagePrimitive, ThreadPrimitive, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike } from '@assistant-ui/react'
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown'
import type { Domain } from '../domain/types'
import { copyText } from '../clipboard'
import { holdUpdates } from '../appUpdate'
import { autoModel, effortOptions, modelShortName, type AppSettings } from '../settings'
import { Icon } from '../navIcons'
import { Empty, Menu } from '../ui'
import { useBack } from '../back'
import { SignInLog } from '../views/SignInLog'
import { voiceAllowed } from '../voice/speech'
import { errorLine, noteDevice } from '../deviceLog'
import { useVoice } from '../voice/useVoice'
import { useRecordings } from '../voice/useRecordings'
import { RecordingChips } from '../voice/RecordingChips'
import { Waveform } from '../voice/Waveform'
import { journalAttachment, journalDays, journalPath, type JournalStore } from '../journal/journal'
import { JournalDays } from '../journal/JournalDays'
import { WorkJournal } from '../journal/workJournal'
import type { CompanionAction, ActionStatus } from './actions'
import { ActionHandlersContext, ActionPart, ReviewList, toReview, type ActionHandlers } from './ActionParts'
import { attachmentAccept, readAttachment, type Attachment } from './attachments'
import { activeModel, baseUrlFor, modelChoices, modelField, providerOf, usesAnthropic } from './aiProvider'
import { AnthropicClient } from './anthropicClient'
import { BridgeCompanionClient } from './bridgeCompanion'
import { BridgeModelClient, KeyFirstClient, borrowBridge, bridgeModelReady, bridgeReachedBefore, rememberBridge } from './bridgeModel'
import { CompanionError, createAnthropicCompanion, createBridgeCompanion, type AssistantReply, type Companion, type PendingApprovals, type Undo } from './companion'
import { buildSystemPrompt, buildWorkPrompt, pastePrompt } from './companionPrompt'
import { continuesThread, routeWithCheck } from './context'
import { newId } from '../format'
import { configuredWorkSignIn, workMicrosoftAuth, WorkSignInNeeded, type WorkCode } from '../data/workMicrosoftAuth'
import { fileText } from './attachments'
import { handOffOf } from './handOff'
import { collectReplies, collectWith, postRelay, relayLookMs, withPhoneChats, withReply } from './phoneRelay'
import { askPairing, notePaired, pairedKey, pairingDone, relaySigner, shownCode } from './relaySigning'
import { attachMail, type MailReader } from './mailTools'
import { memoryFolders } from './memory'
import { clearHistory, conversationTitle, conversationUpdatedAt, deleteConversation, loadHistory, newConversation, resendable, resendsItself, saveConversation, type CompanionConversation, type CompanionTurn } from './companionStore'
import type { CompanionActions, PlanSummary } from './companionTools'
import { GitHubVault, normalizeBranch, normalizeRepo, vaultConfigured, type VaultStore } from './githubVault'
import { GitHubIssues, mayReportIssues, reportingOn, switchReporting, type IssueStore } from '../issues/issues'
import { chatDraft, keepChatDraft } from './chatDraft'
import { JevClient } from './jev'
import { OpenAiCompatClient } from './openAiClient'
import { routeWithJev } from './route'

type BridgeState = 'checking' | 'ready' | 'offline'
/** The personal chat on the work pc's Claude Code: being looked for, in use, or not here. */
type Borrow = 'checking' | 'ready' | 'off'
/** The work chat away from the work pc, through work onedrive: not on this device, waiting on a sign-in, or there. */
type Away = 'off' | 'connect' | 'ready'
/** How often an open chat looks for the work pc's answers. */
const relayPollMs = 2000

// Keys and tokens never contain whitespace; pasting on a phone often adds some.
function compact(value: string): string {
  return value.replace(/\s+/g, '')
}

// For the history list: time of day for today, otherwise the date.
function when(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).toLowerCase()
}

type MessagePart = Exclude<ThreadMessageLike['content'], string>[number]

function actionPart(action: CompanionAction): MessagePart {
  const waiting = action.status === 'pending' || action.status === 'running'
  return {
    type: 'tool-call',
    toolCallId: action.id,
    toolName: action.tool,
    args: {},
    artifact: action,
    ...(waiting ? {} : { result: action.status }),
    ...(action.weight === 'heavy' ? { approval: { id: action.id, dismissible: true, ...(waiting ? {} : { approved: action.status !== 'dismissed' && action.status !== 'expired' }) } } : {}),
  }
}

export function toMessage(turn: CompanionTurn, index: number): ThreadMessageLike {
  const content: MessagePart[] = []
  // A photo still in memory shows as itself; anything else, or a photo from a stored thread, shows by name.
  for (const item of turn.attachments ?? []) {
    content.push(item.kind === 'image' && item.data
      ? { type: 'image', image: `data:${item.mediaType};base64,${item.data}`, filename: item.name }
      : { type: 'file', filename: item.name, data: '', mimeType: item.mediaType })
  }
  if (turn.text.trim() || (!turn.actions?.length && !turn.attachments?.length)) content.push({ type: 'text', text: turn.text })
  for (const action of turn.actions ?? []) content.push(actionPart(action))
  return {
    id: `${turn.at}-${index}`,
    role: turn.role,
    content,
    createdAt: new Date(turn.at),
    ...(turn.error ? { status: { type: 'incomplete', reason: 'error', error: turn.text } } : {}),
  }
}

function textOf(message: AppendMessage): string {
  return message.content.map((part) => part.type === 'text' ? part.text : '').join('').trim()
}

function AttachedImage({ image, filename }: { image: string; filename?: string }) {
  return <img className="turn-image" src={image} alt={filename ?? ''} />
}

function AttachedFile({ filename }: { filename?: string }) {
  return <span className="turn-file">{filename}</span>
}

/** The one button beside the message box: it sends once there is something to send, and is the way into voice until then. */
/** The chat has no title: the top row holds only its controls, and is not drawn when it has none. */
export function ChatHead({ children }: { children?: ReactNode }) {
  if (!Children.toArray(children).length) return null
  return <header className="view-head chat-head">{children}</header>
}

export function composerButton({ voiceSupported, voiceOn, hasText, hasFiles }: { voiceSupported: boolean; voiceOn: boolean; hasText: boolean; hasFiles: boolean }): 'send' | 'voice' {
  if (!voiceSupported) return 'send'
  if (voiceOn) return 'voice'
  return hasText || hasFiles ? 'send' : 'voice'
}

export function UserMessage() {
  return <MessagePrimitive.Root className="turn user"><MessagePrimitive.Content components={{ Image: AttachedImage, File: AttachedFile }} /></MessagePrimitive.Root>
}

/**
 * A reply never draws a picture from an address. The browser would fetch it the moment it is drawn, so an email or a
 * document the model had read could have it send what it knows away inside the address.
 */
export const replyMarkdown = { img: () => null }

function MarkdownText() {
  return <MarkdownTextPrimitive className="md" components={replyMarkdown} />
}

export function AssistantMessage() {
  return <MessagePrimitive.Root className="turn assistant bubble"><MessagePrimitive.Content components={{ Text: MarkdownText, tools: { Fallback: ActionPart } }} /></MessagePrimitive.Root>
}

// The reply on its way (issue #77): three dots that hop one after another, the accent and the text color between them.
export function ThinkingDots() {
  return <div className="turn assistant bubble is-pending" role="status" aria-live="polite" aria-label="thinking">
    <span className="thinking-dot" aria-hidden="true" /><span className="thinking-dot" aria-hidden="true" /><span className="thinking-dot" aria-hidden="true" />
  </div>
}

function withAction(turns: CompanionTurn[], id: string, change: Partial<CompanionAction>): CompanionTurn[] {
  return turns.map((turn) => turn.actions?.some((action) => action.id === id)
    ? { ...turn, actions: turn.actions.map((action) => action.id === id ? { ...action, ...change } : action) }
    : turn)
}

// A hand-off's card is left as it is: it does not hang on the model's turn, so leaving the thread does not close it.
function withStatusForAll(turns: CompanionTurn[], from: ActionStatus[], to: ActionStatus): CompanionTurn[] {
  const moves = (action: CompanionAction) => from.includes(action.status) && !handOffOf(action)
  return turns.map((turn) => turn.actions?.some(moves)
    ? { ...turn, actions: turn.actions.map((action) => moves(action) ? { ...action, status: to } : action) }
    : turn)
}

export function ChatView({ domain, owner = false, settings, actions, summary, hasCalendar = false, onSettings, onChangeSettings, docked = false, talk = false, onTalkStarted, notesVault, userName, prefill, onPrefilled, mail, mailId, mailOff = false, onMailTaken, attach: handed, onAttached, onMemory }: {
  domain: Domain
  /** One of Chase's own devices: the only ones that can file an issue. */
  owner?: boolean
  settings: AppSettings
  /** Notes in the account's OneDrive, used when no github vault is set up. */
  notesVault?: VaultStore
  userName?: string
  actions: CompanionActions
  hasCalendar?: boolean
  summary: PlanSummary
  onSettings?: () => void
  /** The model and effort pickers write through here. */
  onChangeSettings?: (change: Partial<AppSettings>) => void
  docked?: boolean
  /** Open already listening: the "talk" shortcut and the widget land here. */
  talk?: boolean
  onTalkStarted?: () => void
  /** Typed into the composer once, unsent: a new account's first request. */
  prefill?: string
  onPrefilled?: () => void
  /** The personal mailbox, read-only, while the account is connected. */
  mail?: MailReader
  /** A message the mail app handed over: a new thread opens about its conversation. */
  mailId?: string
  /** There is no connected account to read that message with. */
  mailOff?: boolean
  onMailTaken?: () => void
  /** Attached to the next message once: a journal entry sent over from the journal. */
  attach?: Attachment
  onAttached?: () => void
  /** A memory named in a receipt was tapped: open it on the memories screen (issue #79). */
  onMemory?: (name: string) => void
}) {
  // The chat unmounts on every view change. A thread still warm comes back; an older one waits in the history.
  const [conversation, setConversation] = useState<CompanionConversation>(() => {
    const last = loadHistory(domain)[0]
    return last && continuesThread({ turns: last.turns, now: Date.now() }) ? last : newConversation()
  })
  const [history, setHistory] = useState<CompanionConversation[]>()
  // The journal's days, while one is being picked to attach.
  const [journal, setJournal] = useState<{ days?: string[] }>()
  // The cards still waiting on an answer in this thread, and whether they are being shown on their own.
  const waitingCards = useMemo(() => toReview(conversation.turns), [conversation.turns])
  const [review, setReview] = useState(false)
  const reviewing = review && waitingCards.length > 0
  // The list closes itself once the last card is answered, and the next card does not open it again.
  useEffect(() => { if (!waitingCards.length) setReview(false) }, [waitingCards.length])
  // The cards to review, past chats and the journal's days are drawn over the thread: back goes to the chat (issue #80).
  useBack(reviewing || Boolean(history) || Boolean(journal), () => { setReview(false); setHistory(undefined); setJournal(undefined) })
  const [sending, setSending] = useState(false)
  // A card from an earlier message can be approved while a newer one is still being answered: the chat is busy until both are done.
  const busyRef = useRef(0)
  const busy = (on: boolean) => {
    busyRef.current = Math.max(0, busyRef.current + (on ? 1 : -1))
    setSending(busyRef.current > 0)
  }
  // Picked for the next message and not sent yet.
  const [attached, setAttached] = useState<Attachment[]>([])
  const attachedRef = useRef(attached)
  attachedRef.current = attached
  const [reading, setReading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  // A reload would drop them.
  useEffect(() => (attached.length ? holdUpdates() : undefined), [attached.length > 0])
  // A reload would cut off an answer that is still arriving.
  useEffect(() => (sending ? holdUpdates() : undefined), [sending])
  const [openedId, setOpenedId] = useState<string>()
  // Under auto, the model that answered last, shown beside the choice.
  const [answeredBy, setAnsweredBy] = useState<string>()
  const [bridge, setBridge] = useState<BridgeState>(domain === 'work' ? 'checking' : 'ready')
  // On a device that has reached the work bridge before, the personal chat asks it first and spends the personal key only when it is away.
  const [borrow, setBorrow] = useState<Borrow>(() => domain === 'personal' && settings.aiMode !== 'off' && bridgeReachedBefore() ? 'checking' : 'off')
  const [openingMail, setOpeningMail] = useState(false)
  const workAuth = useMemo(() => { const signIn = domain === 'work' ? configuredWorkSignIn() : undefined; return signIn && workMicrosoftAuth(signIn) }, [domain])
  const [away, setAway] = useState<Away>(() => workAuth ? workAuth.connected() ? 'ready' : 'connect' : 'off')
  // The code microsoft is waiting for, while it is being typed there.
  const [workCode, setWorkCode] = useState<WorkCode>()
  const [connectFailed, setConnectFailed] = useState(false)
  useEffect(() => (workCode ? holdUpdates() : undefined), [workCode])
  const mailRef = useRef(mail)
  mailRef.current = mail
  const conversationRef = useRef(conversation)
  // A thread reopened from the history is carried on by the next message, whatever its age or topic.
  const pinnedRef = useRef(false)
  const keepRef = useRef<(follows?: number) => boolean>(() => true)
  const historyRef = useRef<CompanionTurn[]>([])
  const actionsRef = useRef(actions)
  const hasCalendarRef = useRef(hasCalendar)
  hasCalendarRef.current = hasCalendar
  const summaryRef = useRef(summary)
  // Session-only: the way back for each receipt, and the paused model turn behind each card.
  const undosRef = useRef(new Map<string, Undo>())
  const pendingRef = useRef(new Map<string, PendingApprovals>())
  conversationRef.current = conversation
  actionsRef.current = actions
  summaryRef.current = summary

  const apiKey = compact(settings.anthropicApiKey)
  const jevKey = compact(settings.jevApiKey)
  const provider = providerOf(settings.aiProvider)
  const viaBridge = domain === 'personal' && borrow === 'ready'
  // Claude Code only runs anthropic's models, whatever service the key is for.
  const modelSettings = viaBridge ? { ...settings, aiProvider: 'anthropic' } : settings
  const anthropic = usesAnthropic(domain, modelSettings)
  const baseUrl = baseUrlFor(settings)
  const model = activeModel(domain, modelSettings)
  const [copied, setCopied] = useState(false)
  const vaultConfig = { repo: normalizeRepo(settings.githubRepo), token: compact(settings.githubToken), branch: normalizeBranch(settings.vaultBranch) }
  const hasGitHubVault = domain === 'personal' && vaultConfigured(vaultConfig)
  const fallbackVault = domain === 'personal' && !hasGitHubVault ? notesVault : undefined
  const hasVault = hasGitHubVault || Boolean(fallbackVault)
  const keyReady = settings.aiMode === 'key' && apiKey.length > 0 && baseUrl.length > 0 && activeModel(domain, settings).length > 0
  const hasKey = domain === 'work' || viaBridge || keyReady

  const vault = useMemo<VaultStore | undefined>(() => hasGitHubVault ? new GitHubVault(vaultConfig) : fallbackVault, [hasGitHubVault, fallbackVault, vaultConfig.repo, vaultConfig.token, vaultConfig.branch])

  // Reports about the apps are filed from the owner's personal chat only, and only while he has switched it on here:
  // the switch starts off when the app opens and stays as he set it, also when the chat is drawn anew, until he changes it.
  const issueToken = compact(settings.issueToken)
  const canReport = mayReportIssues({ domain, owner, token: issueToken })
  const [reporting, setReporting] = useState(reportingOn)
  const changeReporting = (on: boolean) => {
    switchReporting(on)
    setReporting(on)
  }
  const issues = useMemo<IssueStore | undefined>(() => canReport && reporting ? new GitHubIssues(issueToken) : undefined, [canReport, reporting, issueToken])
  // Read when a message is sent and when a card is approved, so switching it off also stops a card already on screen.
  const issuesRef = useRef(issues)
  issuesRef.current = issues
  // Asked for a report while the switch is off, the chat shows one short card; approving it turns the switch on and files.
  const offerReportingRef = useRef<(() => IssueStore) | undefined>(undefined)
  offerReportingRef.current = canReport && !reporting ? () => { changeReporting(true); return new GitHubIssues(issueToken) } : undefined

  // Where this space's journal is kept: the notes vault, or for work the vault on the work pc.
  const journalStore = useMemo<JournalStore | undefined>(() => domain === 'work' ? new WorkJournal() : vault, [domain, vault])

  const companion = useMemo<Companion | undefined>(() => {
    const systemPrompt = (memoryIndex?: string) => buildSystemPrompt({ domain, summary: summaryRef.current, vaultAvailable: domain === 'work' ? true : hasVault, memoryIndex, notes: fallbackVault ? 'onedrive' : 'homebase', userName, mailAvailable: domain === 'personal' && Boolean(mailRef.current), issuesAvailable: Boolean(issuesRef.current), issuesOff: Boolean(offerReportingRef.current), mail: conversationRef.current.mail, canBlockTime: domain === 'work' ? Boolean(actionsRef.current.blockTime) : hasCalendarRef.current && Boolean(actionsRef.current.blockTime) })
    if (domain === 'work') {
      // The bridge keeps a claude waiting for the next new thread, so the rules go apart from the plan as it is now.
      const workPrompt = () => buildWorkPrompt({ summary: summaryRef.current, userName, canBlockTime: Boolean(actionsRef.current.blockTime) })
      return createBridgeCompanion({ client: new BridgeCompanionClient(), sessionId: () => conversationRef.current.sessionId, systemPrompt: () => workPrompt().rules, plan: () => workPrompt().plan, model: modelShortName(model), effort: settings.chatEffort, actions: () => actionsRef.current })
    }
    if (!hasKey) return undefined
    const keyClient = () => usesAnthropic(domain, settings) ? new AnthropicClient(apiKey) : new OpenAiCompatClient(apiKey, baseUrl, provider.id === 'custom' ? 'the ai service' : provider.label)
    return createAnthropicCompanion({
      // If the bridge goes away mid-conversation an anthropic key carries on with the same models; another service's key waits for the next message.
      // And the other way: a device that has had a bridge asks it when the key's service cannot answer.
      client: viaBridge
        ? new BridgeModelClient(new BridgeCompanionClient(), keyReady && usesAnthropic(domain, settings) ? keyClient() : undefined, () => setBorrow('off'))
        : bridgeReachedBefore() ? new KeyFirstClient(keyClient(), borrowBridge()) : keyClient(),
      model,
      effort: anthropic ? settings.chatEffort : undefined,
      // Whether a message starts its own thread: Jev when there is a key for it, otherwise the smallest model on the
      // anthropic key, and the clock when there is neither.
      route: anthropic && jevKey ? (ask) => routeWithJev(new JevClient(jevKey), ask) : keyReady && usesAnthropic(domain, settings) ? (ask) => routeWithCheck(new AnthropicClient(apiKey), ask) : undefined,
      history: () => historyRef.current,
      keep: (follows) => keepRef.current(follows),
      systemPrompt,
      actions: () => actionsRef.current,
      vault,
      memoryFolder: memoryFolders[domain],
      hasCalendar: () => hasCalendarRef.current,
      mail: () => domain === 'personal' ? mailRef.current : undefined,
      issues: () => issuesRef.current,
      offerReporting: () => offerReportingRef.current,
    })
  }, [domain, hasKey, viaBridge, keyReady, hasGitHubVault, fallbackVault, userName, settings.aiMode, settings.aiProvider, baseUrl, model, settings.anthropicApiKey, settings.jevApiKey, settings.chatEffort, vaultConfig.repo, vaultConfig.token, vaultConfig.branch])

  useEffect(() => {
    if (domain !== 'work') return
    let cancelled = false
    new BridgeCompanionClient().status()
      .then((status) => { rememberBridge(); if (!cancelled) setBridge(status.claude && status.vault ? 'ready' : 'offline') })
      .catch(() => { if (!cancelled) setBridge('offline') })
    return () => { cancelled = true }
  }, [domain])

  // With no work pc to reach, the work chat goes through work onedrive once that is connected.
  const relayFiles = useMemo(() => away === 'ready' && workAuth ? workAuth.files() : undefined, [away, workAuth])
  const viaRelay = domain === 'work' && bridge === 'offline' && Boolean(relayFiles)

  // The sign-in is a code typed at microsoft, in the phone's browser; the chat waits here for it.
  async function connectWork() {
    if (!workAuth || workCode) return
    setConnectFailed(false)
    try {
      const code = await workAuth.askCode()
      setWorkCode(code)
      await workAuth.finish(code)
      setAway('ready')
    } catch (error) {
      noteDevice('chat', 'work connect failed', { kind: errorLine(error) }, true)
      setConnectFailed(true)
    } finally {
      setWorkCode(undefined)
    }
  }

  // The work pc answers when it gets to it. While the chat is open and something is waiting, it looks for the answers.
  useEffect(() => {
    if (!viaRelay || !relayFiles) return
    let busy = false
    let looked = 0
    const look = async (due = false) => {
      const history = loadHistory(domain)
      if (busy || document.hidden || !history.some((item) => item.waiting?.length)) return
      if (!due && Date.now() - looked < relayLookMs(history)) return
      busy = true
      looked = Date.now()
      try {
        const { unpaired } = await collectReplies(relayFiles, domain, (changed) => {
          if (changed.id !== conversationRef.current.id) return
          conversationRef.current = changed
          setConversation(changed)
        })
        // The pc no longer knows this phone, so it asks to be let in again.
        if (unpaired) {
          notePaired(undefined)
          setPairRound((round) => round + 1)
        }
      } catch (error) {
        noteDevice('chat', 'relay read failed', { kind: errorLine(error) }, true)
        // A sign-in that has run out is asked for again, rather than waiting on answers that cannot be read.
        if (error instanceof WorkSignInNeeded) setAway('connect')
      } finally {
        busy = false
      }
    }
    void look(true)
    const timer = window.setInterval(() => { void look() }, relayPollMs)
    const seen = () => { void look(true) }
    document.addEventListener('visibilitychange', seen)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [viaRelay, relayFiles, domain])

  // At the desk a job handed to claude code is asked after at the bridge, the same way: what the session came to lands in the thread.
  useEffect(() => {
    if (domain !== 'work' || bridge !== 'ready') return
    const client = new BridgeCompanionClient()
    let busy = false
    const look = async () => {
      if (busy || document.hidden || !loadHistory(domain).some((item) => item.waiting?.length)) return
      busy = true
      try {
        await collectWith((waiting) => client.handOffResult(waiting.id), domain, (changed) => {
          if (changed.id !== conversationRef.current.id) return
          conversationRef.current = changed
          setConversation(changed)
        })
      } catch {
        // The bridge is asked again at the next look.
      } finally {
        busy = false
      }
    }
    void look()
    const timer = window.setInterval(() => { void look() }, 8000)
    return () => window.clearInterval(timer)
  }, [domain, bridge])

  // The work pc answers only a phone it has let in. Until it has, the phone leaves its key there and shows the six
  // digits the chat on the pc shows beside `approve`; what is typed meanwhile waits and is answered once it is in.
  const [pairRound, setPairRound] = useState(0)
  const [pairing, setPairing] = useState<string>()
  useEffect(() => {
    if (!viaRelay || !relayFiles) return setPairing(undefined)
    let cancelled = false
    let asked = false
    let busy = false
    const signer = relaySigner()
    const look = async () => {
      if (busy || cancelled || document.hidden) return
      busy = true
      try {
        const name = await signer.name()
        if (pairedKey() !== name.id && await pairingDone(relayFiles, signer)) {
          notePaired(name.id)
          noteDevice('chat', 'phone let in')
        }
        if (cancelled) return
        if (pairedKey() === name.id) {
          setPairing(undefined)
          window.clearInterval(timer)
          return
        }
        setPairing(shownCode(name.code))
        if (!asked) {
          await askPairing(relayFiles, signer)
          asked = true
          noteDevice('chat', 'phone asked to be let in')
        }
      } catch (error) {
        noteDevice('chat', 'pairing failed', { kind: errorLine(error) }, true)
        if (error instanceof WorkSignInNeeded) setAway('connect')
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => { void look() }, 4000)
    void look()
    const seen = () => { void look() }
    document.addEventListener('visibilitychange', seen)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [viaRelay, relayFiles, pairRound])

  // At the desk: the phones asking to be let in, each by the six digits it shows.
  const [phonesAsking, setPhonesAsking] = useState<{ id: string; code: string }[]>([])
  useEffect(() => {
    if (domain !== 'work' || bridge !== 'ready') return setPhonesAsking([])
    let cancelled = false
    const look = () => {
      if (document.hidden) return
      new BridgeCompanionClient().phonesAsking().then((asking) => { if (!cancelled) setPhonesAsking(asking) }, () => {})
    }
    look()
    const timer = window.setInterval(look, 15_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [domain, bridge])

  async function answerPhone(id: string, approve: boolean) {
    setPhonesAsking((asking) => asking.filter((phone) => phone.id !== id))
    try {
      await new BridgeCompanionClient().answerPhone(id, approve)
    } catch (error) {
      noteDevice('chat', 'phone not answered', { kind: errorLine(error) }, true)
      new BridgeCompanionClient().phonesAsking().then(setPhonesAsking, () => {})
    }
  }

  // Spoken words land in the message box as they are heard, after whatever was already typed there.
  const composerRef = useRef<{ getState(): { text: string }; setText(text: string): void } | undefined>(undefined)
  const typedRef = useRef('')
  useEffect(() => {
    if (borrow !== 'checking') return
    let cancelled = false
    void bridgeModelReady().then((ready) => { if (!cancelled) setBorrow(ready ? 'ready' : 'off') })
    return () => { cancelled = true }
  }, [borrow])
  // A bridge that was not there when the chat opened is looked for again when the window comes back, without holding the chat.
  useEffect(() => {
    if (borrow !== 'off' || domain !== 'personal' || settings.aiMode === 'off' || !bridgeReachedBefore()) return
    let cancelled = false
    const look = () => {
      if (document.visibilityState !== 'visible' || busyRef.current > 0) return
      void bridgeModelReady().then((ready) => { if (ready && !cancelled) setBorrow('ready') })
    }
    document.addEventListener('visibilitychange', look)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', look)
    }
  }, [borrow, domain, settings.aiMode])

  // What was recorded while nothing could hear lands in the message box once it is written down, after whatever is there, and is never sent on its own.
  const recordings = useRecordings(voiceAllowed(domain) ? 'chat' : undefined, (text) => {
    const box = composerRef.current
    if (!box) throw new Error('no message box')
    box.setText([box.getState().text.trim(), text].filter(Boolean).join(' '))
  })

  const voice = useVoice({
    allowed: voiceAllowed(domain),
    onListen: () => { typedRef.current = composerRef.current?.getState().text.trim() ?? '' },
    onText: (text) => composerRef.current?.setText([typedRef.current, text].filter(Boolean).join(' ')),
    onSend: () => {
      const text = composerRef.current?.getState().text.trim() ?? ''
      if (!text || sending || !companion) return voiceRef.current.stop()
      composerRef.current?.setText('')
      void sendText(text)
    },
    onProblem: (message) => appendTurn({ role: 'assistant', text: message, at: new Date().toISOString(), error: true }),
  })
  const voiceRef = useRef(voice)
  voiceRef.current = voice

  // Opened from the "talk" shortcut or the widget: start listening once the chat can take a message.
  const talkStarted = useRef(false)
  useEffect(() => {
    if (!talk || talkStarted.current || !companion || bridge === 'checking' || borrow === 'checking') return
    talkStarted.current = true
    voiceRef.current.start()
    onTalkStarted?.()
  }, [talk, companion, bridge, borrow, onTalkStarted])

  function update(next: CompanionConversation) {
    conversationRef.current = next
    setConversation(next)
    saveConversation(domain, next)
  }

  function appendTurn(turn: CompanionTurn) {
    update({ ...conversationRef.current, turns: [...conversationRef.current.turns, turn] })
  }

  function failTurn(error: unknown, whole = false) {
    const text = error instanceof CompanionError ? error.message : 'something went wrong'
    const detail = error instanceof CompanionError ? error.detail : undefined
    // Work lines carry a kind only. The service's reason names fields and limits; anything it quotes is cut.
    const why = detail && domain !== 'work' ? { why: errorLine({ name: text, message: detail }) } : {}
    noteDevice('chat', 'reply failed', { space: domain, kind: error instanceof CompanionError ? error.kind : domain === 'work' ? 'other' : errorLine(error), ...why, spoken: voiceRef.current.on }, true)
    if (error instanceof CompanionError && error.kind === 'unreachable' && domain === 'work') setBridge('offline')
    // A message that never got through, with nothing done for it, can go again as it was.
    const retry = whole && error instanceof CompanionError && error.untouched && (error.kind === 'unreachable' || error.kind === 'busy')
    appendTurn({ role: 'assistant', text: detail ? `${text}: ${detail.toLowerCase()}` : text, at: new Date().toISOString(), error: true, ...(retry ? { retry: true } : {}) })
    voiceRef.current.say(text, 'stop')
  }

  // One assistant turn per reply: its words, then its receipts and cards.
  function absorb(reply: AssistantReply) {
    for (const [id, undo] of Object.entries(reply.undos)) undosRef.current.set(id, undo)
    if (reply.pending) {
      for (const id of reply.pending.ids) pendingRef.current.set(id, reply.pending)
    }
    if (reply.model) setAnsweredBy(reply.model)
    const text = reply.text || (reply.actions.length ? '' : 'done')
    update({
      ...conversationRef.current,
      sessionId: reply.sessionId ?? conversationRef.current.sessionId,
      turns: [...conversationRef.current.turns, { role: 'assistant', text, at: new Date().toISOString(), ...(reply.actions.length ? { actions: reply.actions } : {}) }],
    })
    voiceRef.current.say(text)
  }

  // Leaving a thread (reopening another, a handed-over email) closes any card still waiting on it. A new message in the
  // same thread does not: an earlier card stays on screen and can still be approved or dismissed.
  function expirePending() {
    if (!pendingRef.current.size) return
    pendingRef.current.clear()
    update({ ...conversationRef.current, turns: withStatusForAll(conversationRef.current.turns, ['pending', 'running'], 'expired') })
  }

  async function onNew(message: AppendMessage) {
    voiceRef.current.sent()
    await sendText(textOf(message))
  }

  // The journal is only ever read into a message by hand, here: nothing sends it on its own.
  function pickJournal() {
    if (!journalStore) return
    setHistory(undefined)
    setReview(false)
    setJournal({})
    journalStore.listNotes().then((notes) => setJournal((current) => current && { days: journalDays(notes) })).catch(() => {
      setJournal(undefined)
      appendTurn({ role: 'assistant', text: "couldn't load the journal", at: new Date().toISOString(), error: true })
    })
  }

  async function attachJournal(day: string) {
    if (!journalStore) return
    setJournal(undefined)
    setReading(true)
    try {
      const { content } = await journalStore.readNote(journalPath(day))
      setAttached((items) => [...items, journalAttachment(day, content)])
    } catch {
      appendTurn({ role: 'assistant', text: "couldn't open that entry", at: new Date().toISOString(), error: true })
    }
    setReading(false)
  }

  useEffect(() => {
    if (!handed) return
    setAttached((items) => [...items, handed])
    onAttached?.()
  }, [handed])

  function pickFiles() {
    fileInput.current?.click()
  }

  async function attach(files: File[]) {
    setReading(true)
    for (const file of files) {
      try {
        const item = await readAttachment(file)
        setAttached((items) => [...items, item])
      } catch (error) {
        appendTurn({ role: 'assistant', text: error instanceof Error ? error.message : `can't attach ${file.name}`, at: new Date().toISOString(), error: true })
      }
    }
    setReading(false)
  }

  // The send button while files are attached: they can go with no words at all.
  function sendAttached() {
    const composer = runtime.thread.composer
    const text = composer.getState().text.trim()
    composer.setText('')
    void sendText(text)
  }

  // Away from the work pc: the message is left on work onedrive for the pc to answer, and nothing waits on the answer.
  async function sendAway(text: string, attachments: Attachment[]) {
    if (!relayFiles) return
    // Only words can be carried: a text file goes in the message itself, as it does on the pc.
    const words = [...attachments.filter((item) => item.kind === 'text' && item.data !== undefined).map(fileText), text].filter(Boolean).join('\n\n')
    if (!words) return
    attachedRef.current = []
    setAttached([])
    const pinned = pinnedRef.current
    pinnedRef.current = false
    const before = conversationRef.current
    const base = continuesThread({ turns: before.turns, pinned, now: Date.now() }) ? before : newConversation()
    const waiting = { id: newId('relay'), at: new Date().toISOString() }
    const kept = attachments.filter((item) => item.kind === 'text')
    const turn: CompanionTurn = { role: 'user', text, at: waiting.at, relayId: waiting.id, ...(kept.length ? { attachments: kept } : {}) }
    const next: CompanionConversation = { ...base, turns: [...base.turns, turn], waiting: [...(base.waiting ?? []), waiting] }
    update(next)
    try {
      // The rules the thread is started with are the work pc's own. Only the plan as it is now goes along.
      const { plan } = buildWorkPrompt({ summary: summaryRef.current, userName })
      await postRelay(relayFiles, { ...waiting, thread: next.id, text: words, context: plan, model: modelShortName(model), effort: settings.chatEffort }, relaySigner())
    } catch (error) {
      noteDevice('chat', 'relay send failed', { kind: errorLine(error) }, true)
      const failed: CompanionTurn = { role: 'assistant', text: "couldn't send", at: new Date().toISOString(), error: true }
      // Put on the thread it was typed in, wherever the screen has gone since.
      const current = conversationRef.current.id === next.id ? conversationRef.current : loadHistory(domain).find((item) => item.id === next.id) ?? next
      if (conversationRef.current.id === next.id) update(withReply(current, waiting, failed))
      else saveConversation(domain, withReply(current, waiting, failed))
      if (error instanceof WorkSignInNeeded) setAway('connect')
    }
  }

  async function sendText(text: string) {
    const attachments = attachedRef.current
    if (viaRelay) return await sendAway(text, attachments)
    if ((!text && !attachments.length) || sending || !companion) return
    attachedRef.current = []
    setAttached([])
    const before = conversationRef.current
    const turn: CompanionTurn = { role: 'user', text, at: new Date().toISOString(), ...(attachments.length ? { attachments } : {}) }
    const pinned = pinnedRef.current
    pinnedRef.current = false
    // Settled once per message: it carries on the thread, or the thread stays in the history and the message starts a new one.
    // Either way what is on screen afterwards is what the model was given.
    let kept: boolean | undefined
    const settle = (follows?: number) => {
      if (kept !== undefined) return kept
      // A thread opened about an email is about that email until a new chat is started, however long it sits and whatever the message says.
      kept = before.mail ? true : continuesThread({ turns: before.turns, follows, pinned, now: Date.now() })
      if (!kept) {
        // The message starts a new thread, so the old one's cards leave the screen with it.
        undosRef.current.clear()
        if (pendingRef.current.size) {
          pendingRef.current.clear()
          saveConversation(domain, { ...before, turns: withStatusForAll(before.turns, ['pending'], 'expired') })
        }
      }
      update({ ...(kept ? before : newConversation()), turns: [...(kept ? before.turns : []), turn] })
      return kept
    }
    historyRef.current = before.turns
    keepRef.current = settle
    // Shown at once; saved when settled. Work chat is never sent to Jev, so its thread settles on the clock alone.
    const shown = { ...before, turns: [...before.turns, turn] }
    conversationRef.current = shown
    setConversation(shown)
    if (domain === 'work') settle()
    busy(true)
    try {
      const reply = await companion.send(text, attachments)
      settle()
      absorb(reply)
    } catch (error) {
      settle()
      failTurn(error, true)
    } finally {
      busy(false)
    }
  }

  /** Sends the message that failed once more, as it was, on the thread it was typed in. The failure leaves with it. */
  function sendAgain() {
    const { turns } = conversationRef.current
    const asked = resendable(turns)
    if (!asked || busyRef.current > 0 || !companion || viaRelay) return
    noteDevice('chat', 'sending again', { space: domain })
    update({ ...conversationRef.current, turns: turns.slice(0, -2) })
    // Whatever is picked for the next message stays picked for it.
    const picked = attachedRef.current
    attachedRef.current = asked.attachments ?? []
    pinnedRef.current = true
    void sendText(asked.text)
    attachedRef.current = picked
    setAttached(picked)
  }
  const sendAgainRef = useRef(sendAgain)
  sendAgainRef.current = sendAgain

  // A message that failed for want of a connection goes again by itself when the connection is back, while it is still fresh.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return
      if (resendsItself(conversationRef.current.turns, Date.now())) sendAgainRef.current()
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [])

  // A job for claude code on the work pc: the card holds all of it, so it is answered here and not by the model's turn.
  // From the phone it goes by work onedrive, signed like any message; at the desk straight to the bridge. Either way
  // the thread then waits for what the session came to.
  async function decideHandOff(action: CompanionAction, approved: boolean) {
    const handOff = handOffOf(action)
    if (!handOff) return
    if (!approved) return update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, action.id, { status: 'dismissed' }) })
    update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, action.id, { status: 'running' }) })
    const waiting = { id: newId('handoff'), at: new Date().toISOString() }
    const thread = conversationRef.current.id
    try {
      if (viaRelay && relayFiles) await postRelay(relayFiles, { ...waiting, thread, text: handOff.title, handOff }, relaySigner())
      else await new BridgeCompanionClient().handOff(waiting.id, handOff)
      const current = conversationRef.current.id === thread ? conversationRef.current : loadHistory(domain).find((item) => item.id === thread)
      if (!current) return
      const next = { ...current, turns: withAction(current.turns, action.id, { status: 'done' }), waiting: [...(current.waiting ?? []), waiting] }
      if (conversationRef.current.id === thread) update(next)
      else saveConversation(domain, next)
    } catch (error) {
      noteDevice('chat', 'hand-off failed', { kind: errorLine(error) }, true)
      // Still waiting on its card, to be approved again once the pc can be reached.
      if (conversationRef.current.id === thread) update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, action.id, { status: 'pending' }) })
      appendTurn({ role: 'assistant', text: viaRelay ? "couldn't send" : error instanceof Error ? error.message.toLowerCase() : "couldn't hand it over", at: new Date().toISOString(), error: true })
      if (error instanceof WorkSignInNeeded) setAway('connect')
    }
  }

  async function onRespondToToolApproval({ approvalId, approved }: { approvalId: string; approved: boolean }) {
    const pending = pendingRef.current.get(approvalId)
    if (!pending) {
      const card = toReview(conversationRef.current.turns).find((action) => action.id === approvalId && action.status === 'pending')
      if (card && handOffOf(card)) await decideHandOff(card, approved)
      return
    }
    pendingRef.current.delete(approvalId)
    update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, approvalId, { status: 'running' }) })
    const last = !pending.ids.some((id) => pendingRef.current.has(id))
    if (last) busy(true)
    try {
      const decision = await pending.decide(approvalId, approved)
      if (decision.undo) undosRef.current.set(approvalId, decision.undo)
      update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, approvalId, decision.action) })
      if (decision.reply) absorb(decision.reply)
    } catch (error) {
      update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, approvalId, { status: 'failed', error: error instanceof Error ? error.message : 'failed' }) })
      failTurn(error)
    } finally {
      if (last) busy(false)
    }
  }

  const handlers: ActionHandlers = {
    canUndo: (id) => undosRef.current.has(id),
    undo: async (id) => {
      const undo = undosRef.current.get(id)
      if (!undo) return
      try {
        await undo()
        undosRef.current.delete(id)
        update({ ...conversationRef.current, turns: withAction(conversationRef.current.turns, id, { status: 'undone' }) })
      } catch (error) {
        appendTurn({ role: 'assistant', text: `undo failed: ${error instanceof Error ? error.message.toLowerCase() : 'something went wrong'}`, at: new Date().toISOString(), error: true })
      }
    },
    openMemory: domain === 'personal' ? onMemory : undefined,
  }

  // The work thread is a Claude Code session on this pc, so a terminal can pick it up where the chat left off.
  async function openInSessionRunner() {
    const { id, sessionId } = conversationRef.current
    if (!sessionId) return
    try {
      await new BridgeCompanionClient().openInSessionRunner(sessionId, conversationTitle(conversationRef.current).slice(0, 60))
      setOpenedId(id)
    } catch (error) {
      appendTurn({ role: 'assistant', text: error instanceof Error ? error.message.toLowerCase() : 'something went wrong', at: new Date().toISOString(), error: true })
    }
  }

  // Session-only state belongs to the thread that made it: a fresh or reopened thread starts without it.
  function show(next: CompanionConversation) {
    undosRef.current.clear()
    pendingRef.current.clear()
    conversationRef.current = next
    setConversation(next)
    setHistory(undefined)
  }

  function startNew() {
    pinnedRef.current = false
    show(newConversation())
  }

  function reopen(past: CompanionConversation) {
    expirePending()
    show(past)
    pinnedRef.current = true
  }

  function openHistory() {
    setReview(false)
    setHistory(loadHistory(domain))
    // On the work pc, the threads typed on the phone are listed with the ones typed here.
    if (domain !== 'work' || bridge !== 'ready') return
    new BridgeCompanionClient().phoneChats().then((chats) => setHistory((current) => current && withPhoneChats(current, chats)), () => {})
  }

  function remove(id: string) {
    deleteConversation(domain, id)
    if (domain === 'work' && bridge === 'ready') void new BridgeCompanionClient().forgetPhoneChat(id).catch(() => {})
    setHistory((items) => items?.filter((item) => item.id !== id))
    if (id === conversationRef.current.id) {
      undosRef.current.clear()
      pendingRef.current.clear()
      const next = newConversation()
      conversationRef.current = next
      setConversation(next)
    }
  }

  function removeAll() {
    if (!window.confirm('delete all conversations?')) return
    clearHistory(domain)
    setHistory([])
    if (conversationRef.current.turns.length) remove(conversationRef.current.id)
  }

  // The mail app handed a message over: a fresh thread opens about its whole conversation, and every message after stays on it.
  useEffect(() => {
    if (!mailId || domain !== 'personal') return
    const failed = (reason: string) => {
      show(newConversation())
      appendTurn({ role: 'assistant', text: reason, at: new Date().toISOString(), error: true })
    }
    if (!mail) {
      if (!mailOff) return
      failed('connect microsoft in settings to open that email')
      onMailTaken?.()
      return
    }
    let cancelled = false
    setOpeningMail(true)
    expirePending()
    mail.thread(mailId)
      .then((messages) => {
        if (cancelled) return
        show({ ...newConversation(), mail: attachMail(mailId, messages) })
      }, (error: unknown) => {
        if (!cancelled) failed(`could not open that email: ${error instanceof Error ? error.message.toLowerCase() : 'something went wrong'}`)
      })
      .finally(() => {
        if (cancelled) return
        setOpeningMail(false)
        onMailTaken?.()
      })
    return () => { cancelled = true }
  }, [mailId, mail, mailOff, domain])

  // While the bridge is still being looked for, a missing key is not yet the answer.
  const lookingForWork = bridge === 'checking'
  const unavailable = domain === 'personal' ? !hasKey && borrow !== 'checking' : bridge === 'offline' && !viaRelay

  async function copyPlan() {
    if (!await copyText(pastePrompt({ summary: summaryRef.current, userName }))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const runtime = useExternalStoreRuntime({
    messages: conversation.turns,
    convertMessage: toMessage,
    isRunning: sending,
    isDisabled: unavailable || lookingForWork || borrow === 'checking' || openingMail,
    onNew,
    onRespondToToolApproval,
  })
  composerRef.current = runtime.thread.composer
  // An unsent draft is put back when the chat is drawn anew, and kept as it changes: sending or deleting it empties it.
  // Each space has its own, so switching space never carries one space's words into the other.
  useEffect(() => {
    const composer = runtime.thread.composer
    const draft = chatDraft(domain)
    if (composer.getState().text !== draft) composer.setText(draft)
    return composer.subscribe(() => keepChatDraft(domain, composer.getState().text))
  }, [runtime, domain])
  const [hasText, setHasText] = useState(false)
  useEffect(() => {
    const composer = runtime.thread.composer
    const read = () => setHasText(composer.getState().text.trim().length > 0)
    read()
    return composer.subscribe(read)
  }, [runtime])
  const button = composerButton({ voiceSupported: voice.supported, voiceOn: voice.on, hasText, hasFiles: attached.length > 0 })

  useEffect(() => {
    if (!prefill || unavailable) return
    runtime.thread.composer.setText(prefill)
    onPrefilled?.()
  }, [prefill, unavailable])

  return <section className={`chat${docked ? ' is-docked' : ''}`} aria-label="chat">
    <ChatHead>
      {!unavailable && domain === 'work' && conversation.sessionId && <button className="pill" type="button" disabled={sending || openedId === conversation.id} onClick={() => { void openInSessionRunner() }}>{openedId === conversation.id ? 'opened in session runner' : 'open in session runner'}</button>}
      {!unavailable && waitingCards.length > 0 && <button className="secondary small" type="button" aria-pressed={reviewing} onClick={() => { setHistory(undefined); setJournal(undefined); setReview(!reviewing) }}>{reviewing ? 'back to chat' : `${waitingCards.length} to review`}</button>}
      {!unavailable && <Menu
        controls={<>
          <label className="menu-field">model<select className="picker" aria-label="model" value={model} onChange={(event) => onChangeSettings?.({ [modelField(domain, modelSettings)]: event.target.value })}>
            {modelChoices(domain, modelSettings).map((option) => <option key={option} value={option}>{option === autoModel && answeredBy ? `auto · ${modelShortName(answeredBy)}` : anthropic ? modelShortName(option) : option}</option>)}
          </select></label>
          {anthropic && model !== autoModel && <label className="menu-field">effort<select className="picker" aria-label="effort" value={settings.chatEffort} onChange={(event) => onChangeSettings?.({ chatEffort: event.target.value as AppSettings['chatEffort'] })}>
            {effortOptions.map((level) => <option key={level} value={level}>{level}</option>)}
          </select></label>}
          {canReport && <label className="menu-field">report issues<input type="checkbox" role="switch" checked={reporting} onChange={(event) => changeReporting(event.target.checked)} /></label>}
        </>}
        items={[
          { label: 'new chat', onSelect: startNew, disabled: !conversation.turns.length && !conversation.mail },
          { label: history ? 'back to chat' : 'past chats', onSelect: () => (history ? setHistory(undefined) : openHistory()) },
          ...(viaRelay ? [] : [{ label: 'upload', onSelect: pickFiles, disabled: reading }]),
          ...(journalStore && !viaRelay ? [{ label: journal ? 'back to chat' : 'add journal entry', onSelect: () => (journal ? setJournal(undefined) : pickJournal()), disabled: reading }] : []),
        ]}
      />}
    </ChatHead>
    {unavailable
      ? <Empty>{domain === 'personal'
        ? settings.aiMode === 'paste'
          ? <button className="link" type="button" onClick={() => { void copyPlan() }}>{copied ? 'copied' : 'copy my plan for another ai app'}</button>
          : settings.aiMode === 'off'
            ? <>ai is off · <button className="link" type="button" onClick={onSettings}>turn it on in settings</button></>
            : <>no api key · <button className="link" type="button" onClick={onSettings}>add one in settings</button></>
        : workCode
          ? <>{workCode.userCode} · <a className="link" href={`${workCode.uri}?otc=${encodeURIComponent(workCode.userCode)}`} target="_blank" rel="noreferrer" onClick={() => { void navigator.clipboard?.writeText(workCode.userCode).catch(() => {}) }}>copy and open microsoft</a></>
          : away === 'connect'
          ? <>{connectFailed ? "couldn't connect · " : ''}<button className="link" type="button" onClick={() => { void connectWork() }}>connect work onedrive</button>{connectFailed && <> · <SignInLog link /></>}</>
          : 'only on the work pc'}</Empty>
      : <AssistantRuntimeProvider runtime={runtime}>
        <ActionHandlersContext.Provider value={handlers}>
          <ThreadPrimitive.Root className="thread">
            {reviewing
              ? <ReviewList actions={waitingCards} respond={(approvalId, approved) => onRespondToToolApproval({ approvalId, approved })} />
              : journal
              ? <div className="chat-history"><JournalDays days={journal.days} onOpen={(day) => { void attachJournal(day) }} /></div>
              : history
              ? <HistoryList items={history} currentId={conversation.id} onOpen={reopen} onDelete={remove} onDeleteAll={removeAll} />
              : <ThreadPrimitive.Viewport className="thread-viewport">
                {conversation.mail && <p className="chat-about"><Icon name="mail" size={16} /><span>{conversation.mail.subject}</span>{conversation.mail.from && <small>{conversation.mail.from}</small>}</p>}
                <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
                <ThreadPrimitive.If running><ThinkingDots /></ThreadPrimitive.If>
                {!sending && resendable(conversation.turns) && <div className="turn assistant"><button className="link" type="button" onClick={sendAgain}>send again</button></div>}
                {Boolean(conversation.waiting?.length) && !pairing && <div className="turn assistant is-waiting" aria-live="polite">waiting for the work pc</div>}
                {pairing && <div className="turn assistant is-waiting" aria-live="polite">approve on the work pc · {pairing}</div>}
                {phonesAsking.map((phone) => <div key={phone.id} className="turn assistant">phone · {shownCode(phone.code)} · <button className="link" type="button" onClick={() => { void answerPhone(phone.id, true) }}>approve</button> · <button className="link" type="button" onClick={() => { void answerPhone(phone.id, false) }}>dismiss</button></div>)}
              </ThreadPrimitive.Viewport>}
            <input ref={fileInput} type="file" hidden multiple accept={attachmentAccept} onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void attach(files) }} />
            {attached.length > 0 && <ul className="attached" aria-label="attached">
              {attached.map((item, index) => <li key={`${item.name}-${index}`}>
                {item.kind === 'image' && item.data ? <img src={`data:${item.mediaType};base64,${item.data}`} alt={item.name} /> : <span>{item.name}</span>}
                <button type="button" aria-label={`remove ${item.name}`} onClick={() => setAttached((items) => items.filter((_, at) => at !== index))}><Icon name="close" size={14} /></button>
              </li>)}
            </ul>}
            {recordings.length > 0 && <RecordingChips recordings={recordings} />}
            <ComposerPrimitive.Root className="composer">
              <MessageBox placeholder={composerPlaceholder({ checkingWork: lookingForWork || borrow === 'checking', openingMail, voice: voice.state })} />
              {button === 'voice'
                ? <button className={`composer-mic${voice.state !== 'idle' ? ` is-${voice.state}` : ''}`} type="button" aria-pressed={voice.on} aria-label={voice.on ? 'stop' : 'talk'} disabled={sending && !voice.on} onClick={voice.toggle}><Waveform live={voice.state === 'listening' || voice.state === 'recording'} /></button>
                : attached.length
                  ? <button className="composer-send" type="button" aria-label="send" disabled={sending || reading} onClick={sendAttached}><Icon name="send" size={18} /></button>
                  : <ComposerPrimitive.Send className="composer-send" aria-label="send"><Icon name="send" size={18} /></ComposerPrimitive.Send>}
            </ComposerPrimitive.Root>
          </ThreadPrimitive.Root>
        </ActionHandlersContext.Provider>
      </AssistantRuntimeProvider>}
  </section>
}

/** What the empty message box says: only what is happening right now. At rest it is blank, with no `message` ghost text. */
export function composerPlaceholder({ checkingWork, openingMail, voice }: { checkingWork: boolean; openingMail: boolean; voice: string }): string | undefined {
  if (checkingWork) return 'checking work pc'
  if (openingMail) return 'opening email'
  if (voice === 'listening') return 'listening'
  if (voice === 'recording') return 'recording'
  return undefined
}

/** The message box. The browser sizes it from its own wrapping (`field-sizing: content` on `.composer-input`), so it stays one line
 *  until the words reach its edge. The autosize that measured a hidden copy grew it a few words early. */
export function MessageBox({ placeholder }: { placeholder?: string }) {
  return <ComposerPrimitive.Input className="composer-input" aria-label="message" placeholder={placeholder} asChild>
    <textarea rows={1} />
  </ComposerPrimitive.Input>
}

export function HistoryList({ items, currentId, onOpen, onDelete, onDeleteAll }: {
  items: CompanionConversation[]
  currentId?: string
  onOpen: (item: CompanionConversation) => void
  onDelete: (id: string) => void
  onDeleteAll: () => void
}) {
  if (!items.length) return <div className="chat-history"><Empty>no past conversations</Empty></div>
  return <div className="chat-history" aria-label="past conversations">
    <ul className="history-list">
      {items.map((item) => {
        const title = conversationTitle(item)
        const count = item.turns.length
        return <li key={item.id} className={item.id === currentId ? 'is-current' : ''}>
          <button className="history-main" type="button" onClick={() => onOpen(item)}>
            <span className="history-title">{title}</span>
            <small>{when(conversationUpdatedAt(item))} · {count} {count === 1 ? 'message' : 'messages'}</small>
          </button>
          <button className="history-delete" type="button" aria-label={`delete ${title}`} onClick={() => onDelete(item.id)}><Icon name="close" size={18} /></button>
        </li>
      })}
    </ul>
    <div className="actions"><button className="link" type="button" onClick={onDeleteAll}>delete all</button></div>
  </div>
}
