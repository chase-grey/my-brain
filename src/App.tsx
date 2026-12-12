import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { InteractionRequiredAuthError } from '@azure/msal-browser'
import type { CalendarBlock } from './data/calendarGraphProvider'
import type { InboxCounts } from './data/mailGraphProvider'
import { addDays, blockWindow, eventsOn, keptPick, reconcileHeldGoal, timeNow } from './domain/calendar'
import { configuredPersonalClientId, createPersonalGraphData, type PersonalGraphData } from './data/personalGraphData'
import { mergePersonalTasks } from './data/personalTaskSync'
import { loadTaskWrites, saveTaskWrites, sendTaskWrites, waitingCreates, withChange, withCreate, withDelete, withWaitingChanges } from './data/taskWrites'
import { afterSending, changedIds, keepsRecord, loadWaiting, metaSnapshot, reconcileMeta, saveWaiting, waitingEntries } from './data/taskMetaSync'
import type { TaskMeta } from './domain/types'
import type { TaskProvider } from './data/taskProvider'
import { WorkBridgeProvider, workTaskList } from './data/workBridgeProvider'
import { mergeWorkTasks } from './data/workTaskSync'
import { demoProviderTasks, demoTaskMetadata } from './demoData'
import { useFitColumns } from './fitColumns'
import { besideThisApp, openingSpace } from './site'
import { splitRail, useRailSlots } from './rail'
import { buildNowPlan, isDoneToday, thisWeekCommitments, todayCommitments } from './domain/personalNow'
import { doneToday } from './domain/doneToday'
import { currentStore, duplicateItems, visibleStoreItems, withOrderState, withStoreOrder, withStoreToggled, type OrderState } from './domain/shopping'
import { projectTasks } from './domain/taskProjection'
import { buildWeekReceipt } from './domain/receipt'
import { careRoutines, mergeRoutines, routineEntries, routineHere, routineRecords, withTick, type Gone } from './domain/routine'
import type { Domain, Energy, Goal, HabitEntry, Place, Priority, StoreType, Task } from './domain/types'
import { loadLastSync, saveLastSync } from './lastSync'
import { WEEKLY_MIN } from './domain/noiseEngine'
import { loadProductState, saveProductState, withMoneyReading, type ProductState } from './productState'
import { fetchTrackerSummary, newerSummary, readTrackerSummary, readTrackerToken, type TrackerSummary } from './domain/bodyTracker'
import { loadSettings, saveSettings, type AppSettings } from './settings'
import { currentPlace as placeNow, isGone, placeFromWifi, spaceFollower } from './domain/whereabouts'
import { savedPlaces, spotFromWifi } from './domain/places'
import { useWifi, watchWifi } from './native/wifi'
import { isNativeApp } from './native/platform'
import { applyDeviceSetup, loadAccount, saveAccount, setupFromHash, showsWork, takesSetupLink, type DeviceAccount } from './account'
import { accountFile, accountFileFrom, mergeAccountFile, type AccountFile } from './settingsSync'
import { mergeRatings, ratingEntries } from './domain/sliceRating'
import { GitHubVault, normalizeBranch, normalizeRepo, vaultConfigured } from './companion/githubVault'
import { offlineNotes, syncNotes, waitingCount } from './notes/offline'
import type { Attachment } from './companion/attachments'
import { WorkJournal } from './journal/workJournal'
import { withChallengeIn, withThingIn } from './domain/areas'
import { buildPlanSummary, companionGoal, companionTask, progressItems, summarizeBlock, summarizeGoal, summarizeProject, summarizeStep, summarizeTask, type CompanionActions, type GoalChanges } from './companion/companionTools'
import { openSteps, sessionsOn, stepIdOf, stepsDoneOn, stepsOf, withOpenSteps, withSession, withStepToggled, withoutSession } from './domain/projectSteps'
import { goalsInLastWeek, projectOfferedHere } from './goals/goalData'
import { isListedProject, withProjectDone, withProjectReopened } from './domain/standing'
import { blockProblem, blockSpan, blocksFor, reconcileBlock, withBlockChange, type BlockCalendar, type BlockInput, type TimeBlock } from './domain/timeBlock'
import { Icon, type IconName } from './navIcons'
import { newId, today } from './format'
import { Empty, Menu, type MenuItem } from './ui'
import { useKeyboardInset } from './useKeyboardInset'
import { pushWidget, widgetSnapshot } from './native/widget'
import { pushReminders } from './native/reminders'
import { localMoment, phoneReminders } from './domain/remind'
import { syncPhoneRest } from './native/health'
import { moneyBriefing } from './domain/money'
import { moneyReader } from './companion/moneyRead'
import { draftMailTask } from './companion/mailTask'
import type { MailTaskDraft } from './domain/mailTask'
import { mailNote } from './domain/mailNote'
import { attachMail } from './companion/mailTools'
import { guessModel, useTaskGuesses } from './companion/taskGuesses'
import { BridgeCompanionClient } from './companion/bridgeCompanion'
import { bridgeModelReady, bridgeReachedBefore } from './companion/bridgeModel'
import { answerWhileOpen, setRelayStore } from './companion/personalRelay'
import { guessesTaken, nextToSort } from './domain/taskGuess'
import { TodayView } from './views/TodayView'
import { ProgressView } from './views/ProgressView'
import { bumpsBetween, recordBumps } from './review/bumpLog'
import { useReviews } from './review/useReviews'
import { GoalsView, type GoalEdit } from './views/GoalsView'
import type { NoteStart } from './notes/NotesView'
import { StoresView } from './views/StoresView'
import { useScreenPlace } from './scrollPlace'
import { TasksView } from './views/TasksView'
import { QuickAdd } from './views/QuickAdd'
import { quickAddOn, quickDefaults } from './domain/quickAdd'
import { SettingsView, type ConnectionStatus } from './views/SettingsView'
import { UpdateToast } from './views/UpdateToast'
import { checkForUpdate, halfDone, holdUpdates, useAppUpdate } from './appUpdate'
import { TaskPage } from './views/TaskPage'
import { ProjectPicker, ProjectSheet } from './views/ProjectSheet'
import { RetriageSheet } from './views/RetriageSheet'
import { splitOverdue } from './domain/overdue'
import { TripsView } from './views/TripsView'
import { calendarRules, loadMadeRuleTasks, reconcileRuleTasks, rulesWindow, saveMadeRuleTasks, type RulePlan } from './domain/calendarRules'
import { importCalendarTrips, loadSeenTripEvents, saveSeenTripEvents, tripsAheadDays } from './trips/calendarTrips'
import { WorkScreens } from './views/WorkScreens'
import { SessionsView } from './views/SessionsView'
import { MemoriesView } from './views/MemoriesView'
import { memoryFolders } from './companion/memory'
import { WelcomeView } from './views/WelcomeView'
import { Tour } from './views/Tour'
import { currentStep, stepsFor, useGuide } from './tour'
import { SetupLanding, landsOnInstall } from './views/SetupLanding'
import { openInChrome, useInstallPrompt } from './installPrompt'
import { aboutThisDevice, errorLine, noteDevice, onDeviceProblem, sendDeviceLog } from './deviceLog'

type View = 'today' | 'tasks' | 'progress' | 'dashboard' | 'chat' | 'notes' | 'journal' | 'stores' | 'trips' | 'memories' | 'goals' | 'sessions' | 'settings' | 'task'
const taskStorageKey = (domain: Domain) => `my-brain.${domain}.tasks.v1`
const goneKey = (domain: Domain) => `my-brain.${domain}.routines-gone.v1`

/** The repeating tasks deleted on this device or heard deleted from the account, so none is seeded or synced back. */
function loadGone(domain: Domain): Gone {
  try {
    return JSON.parse(localStorage.getItem(goneKey(domain)) ?? '{}') as Gone
  } catch {
    return {}
  }
}

function saveGone(gone: Gone, domain: Domain): void {
  try {
    localStorage.setItem(goneKey(domain), JSON.stringify(gone))
  } catch {
    // Without storage the delete still stands until the app is closed.
  }
}

/** The days ticked on the old personal care card, read before the product state drops that habit. */
function oldCareEntries(): HabitEntry[] {
  try {
    return (JSON.parse(localStorage.getItem('my-brain.personal.product.v1') ?? '{}') as { habitEntries?: HabitEntry[] }).habitEntries ?? []
  } catch {
    return []
  }
}
const dockedQuery = '(min-width: 87.5rem)'
// Work reviews a dashboard where personal reviews progress; the other tab moves under more.
/** The screens past the main ones: under … on the phone, and on the rail itself wherever a monitor has the room (src/rail.ts). */
const moreViewsFor = (domain: Domain): { view: View; icon: IconName }[] => [
  { view: 'tasks', icon: 'tasks' },
  // Personal has notes, with the journal a folder inside them. Work has the journal alone, kept on the work pc.
  { view: domain === 'personal' ? 'notes' : 'journal', icon: 'journal' },
  ...(domain === 'personal' ? [{ view: 'stores', icon: 'stores' }, { view: 'trips', icon: 'trips' }] as const : [{ view: 'progress', icon: 'progress' }] as const),
  // What the personal chat remembers, to look through and change by hand (issue #79). The work chat's memory is Claude Code's own, on the work pc.
  ...(domain === 'personal' ? [{ view: 'memories', icon: 'memories' }] as const : []),
  { view: 'goals', icon: 'goals' },
  // The claude code sessions open on the work pc, to look in on from the desk or the phone.
  ...(domain === 'work' ? [{ view: 'sessions', icon: 'sessions' }] as const : []),
  { view: 'settings', icon: 'settings' },
]
const primaryViewsFor = (domain: Domain): { view: View; icon: IconName }[] => [
  { view: 'today', icon: 'today' },
  domain === 'work' ? { view: 'dashboard', icon: 'dashboard' } : { view: 'progress', icon: 'progress' },
  { view: 'chat', icon: 'chat' },
]
// The work journal lives in the work vault, behind the bridge.
const workJournal = new WorkJournal()
const NotesView = lazy(() => import('./notes/NotesView').then((module) => ({ default: module.NotesView })))
const ChatView = lazy(() => import('./companion/ChatView').then((module) => ({ default: module.ChatView })))
const ShareLanding = lazy(() => import('./transcripts/ShareLanding'))
/** The screens made of cards, which src/fitColumns.ts lays out to fit a monitor. */
const deckViews: View[] = ['today', 'tasks', 'progress', 'goals', 'settings', 'trips', 'memories', 'sessions']
const views: View[] = ['today', 'tasks', 'progress', 'dashboard', 'chat', 'notes', 'journal', 'stores', 'trips', 'memories', 'goals', 'sessions', 'settings', 'task']

function parseHash(): { view: View; taskId?: string } {
  if (typeof location === 'undefined') return { view: 'today' }
  const [name, id] = location.hash.replace(/^#/, '').split('/')
  // #task/mail/<message id> is a new task, not a task named mail.
  if (name === 'task') return { view: 'task', taskId: mailTaskIdFromHash(location.hash) ? undefined : id || undefined }
  return { view: views.includes(name as View) ? name as View : 'today' }
}

const talkHash = '#chat/talk'
// #chat/mail/<message id> is how the mail app hands a message over to talk about.
const mailHash = '#chat/mail/'

export function mailIdFromHash(hash: string): string | undefined {
  if (!hash.startsWith(mailHash)) return undefined
  try {
    return decodeURIComponent(hash.slice(mailHash.length)) || undefined
  } catch {
    return undefined
  }
}

// #task/mail/<message id> is how the mail app hands a message over to make a task of.
const mailTaskHash = '#task/mail/'

export function mailTaskIdFromHash(hash: string): string | undefined {
  if (!hash.startsWith(mailTaskHash)) return undefined
  try {
    return decodeURIComponent(hash.slice(mailTaskHash.length)) || undefined
  } catch {
    return undefined
  }
}

/** How long the form waits on the email and the model before it opens to be filled by hand. */
const mailTaskWaitMs = 30_000

/** A task being made from an email: read and drafted in the background, then shown as a filled form. */
type MailTask = { id: string; draft?: MailTaskDraft; problem?: string }

/** A task still under new to sort. */
function toSort(task: Task): boolean {
  return task.metadataComplete === false && !task.completed && !task.storeType
}

function hashFor(view: View, taskId?: string): string {
  return view === 'task' && taskId ? `#task/${taskId}` : `#${view}`
}

function errorMessage(error: unknown): string {
  if (error instanceof InteractionRequiredAuthError) return 'reconnect microsoft to allow calendar and mail'
  return error instanceof Error ? error.message.toLowerCase() : 'sync failed'
}

function workErrorMessage(error: unknown): string {
  if (error instanceof TypeError) return 'start the work bridge with npm run bridge'
  return errorMessage(error)
}

const workResyncAfterMs = 5 * 60 * 1000
// Personal tasks are read again when the app comes back to the front, so what was sorted on another device shows without a restart.
const personalResyncAfterMs = 60 * 1000

/** The owner's starting tasks. Anyone else starts with none: these are Chase's errands, not theirs. */
function initialTasks(domain: Domain, owner: boolean): Task[] {
  if (!owner) return []
  const projection = projectTasks(demoProviderTasks, demoTaskMetadata)
  const tasks: Task[] = [
    ...projection.triaged.map((task) => ({ ...task, metadataComplete: true })),
    ...projection.untriaged.map((task) => ({
      ...task,
      taskId: task.id,
      estimateMin: 30,
      originalEstimateMin: 30,
      priority: 3 as Priority,
      energy: 'shallow' as Energy,
      pinned: false,
      carries: 0,
      metadataComplete: false,
    })),
    {
      id: 'work-email-zero', taskId: 'work-email-zero', domain: 'work', title: 'clear email', completed: false,
      estimateMin: 30, originalEstimateMin: 30, priority: 2, energy: 'shallow', place: ['office'],
      mode: 'email', kind: 'execution', recurrence: 'weekdays-135', timeWindow: 'day', pinned: false, carries: 0, metadataComplete: true,
    },
    ...(domain === 'personal' ? careRoutines(oldCareEntries()) : []),
  ]
  return tasks.filter((task) => task.domain === domain)
}

function loadTasks(domain: Domain, owner: boolean): Task[] {
  try {
    const stored = localStorage.getItem(taskStorageKey(domain)) ?? localStorage.getItem('my-brain.tasks.v1')
    if (stored) {
      const loaded = (JSON.parse(stored) as Task[]).filter((task) => task.domain === domain && !task.triageForTaskId).map((task) => ({
        ...task,
        storeType: currentStore(task.storeType),
      }))
      const gone = loadGone(domain)
      const missingRoutines = initialTasks(domain, owner).filter((task) => task.recurrence && !gone[task.id] && !loaded.some((item) => item.id === task.id))
      // Kept at once: the vitamins' days come from the old card's record, which the product state is about to drop.
      if (missingRoutines.length) try { localStorage.setItem(taskStorageKey(domain), JSON.stringify([...loaded, ...missingRoutines])) } catch { /* they are still here until the app is closed */ }
      return [...loaded, ...missingRoutines]
    }
  } catch {
    // Storage can be unavailable in privacy modes; the app still works in memory.
  }
  return initialTasks(domain, owner)
}

/**
 * The account this device opens as. A setup link from another of your devices (#setup=...) sets it
 * up on the spot and is taken out of the address, so the keys it carried don't sit in history.
 */
let openedFromSetupLink = false

function initialAccount(): DeviceAccount {
  const setup = typeof location === 'undefined' ? undefined : setupFromHash(location.hash)
  if (!setup) return loadAccount()
  const current = loadAccount()
  if (!takesSetupLink(current)) {
    history.replaceState(null, '', `${location.pathname}${location.search}#today`)
    return current
  }
  openedFromSetupLink = true
  const applied = applyDeviceSetup(setup, loadSettings('personal'))
  saveSettings(applied.settings, 'personal')
  saveAccount(applied.account)
  history.replaceState(null, '', `${location.pathname}${location.search}#today`)
  return applied.account
}

export default function App() {
  const [account, setAccount] = useState(initialAccount)
  const [domain, setDomain] = useState<Domain>(() => {
    const hash = typeof location === 'undefined' ? '' : location.hash
    return openingSpace(showsWork(account), Boolean(mailIdFromHash(hash) || mailTaskIdFromHash(hash)))
  })
  useKeyboardInset()
  // At work the phone is in the work space. It goes by the place `auto` shows on today, from the same readings.
  const hasWork = showsWork(account) && account.setupComplete
  useEffect(() => {
    if (!hasWork || !isNativeApp()) return
    const follow = spaceFollower(Boolean(mailIdFromHash(location.hash) || mailTaskIdFromHash(location.hash)))
    let shown: Place | undefined
    let waiting = false
    return watchWifi((reading) => {
      if (document.visibilityState !== 'visible') return
      const named = loadSettings('personal')
      const now = placeNow(undefined, reading, named.homeWifi, named.workWifi)
      const by = placeFromWifi(reading, named.homeWifi, named.workWifi) ? 'wifi' : 'clock'
      if (now !== shown) noteDevice('where', `${now} by ${by}`)
      shown = now
      const next = follow(now, () => {
        const waits = halfDone()
        // Said once, not at every reading while the draft is there.
        if (waits && !waiting) noteDevice('space', 'waits, half done')
        waiting = waits
        return waits
      })
      if (!next) return
      waiting = false
      noteDevice('space', `${next} by ${by}`)
      setDomain(next)
    })
  }, [hasWork])
  const [landing, setLanding] = useState(() => openedFromSetupLink && landsOnInstall())
  const [kickoff, setKickoff] = useState<string>()
  const updateAccount = (next: DeviceAccount) => { saveAccount(next); setAccount(next) }
  if (!account.setupComplete) {
    return <WelcomeView onDone={(next, settings, finish) => {
      saveSettings(settings, 'personal')
      // With a key to answer it, setup ends in a conversation rather than an empty today.
      if (finish?.kickoff) { setKickoff(finish.kickoff); history.replaceState(null, '', `${location.pathname}${location.search}#chat`) }
      updateAccount(next)
    }} />
  }
  if (landing) return <SetupLanding name={account.name} onDone={() => setLanding(false)} />
  const shownDomain = showsWork(account) ? domain : 'personal'
  return <Workspace key={shownDomain} activeDomain={shownDomain} onDomain={setDomain} account={account} onAccount={updateAccount} kickoff={kickoff} onKickoffUsed={() => setKickoff(undefined)} />
}

const accountPushDelayMs = 1500

export function Workspace({ activeDomain, onDomain, account, onAccount, kickoff, onKickoffUsed }: { activeDomain: Domain; onDomain: (domain: Domain) => void; account: DeviceAccount; onAccount: (account: DeviceAccount) => void; kickoff?: string; onKickoffUsed?: () => void }) {
  const [view, setView] = useState<View>(() => parseHash().view)
  const { ready: updateReady, byHand: updateByHand } = useAppUpdate()
  const [docked, setDocked] = useState(() => typeof matchMedia === 'function' && matchMedia(dockedQuery).matches)
  const [tasks, setTasks] = useState<Task[]>(() => loadTasks(activeDomain, account.owner))
  // The time picked on today. Until one is picked the calendar chooses, and chat is told no number.
  const [pick, setPick] = useState<{ min: number; at: number }>()
  const [energy, setEnergy] = useState<Energy>('shallow')
  const [placeOverride, setPlaceOverride] = useState<Place | undefined>()
  const [activeStore, setActiveStore] = useState<StoreType>('grocery')
  const [settings, setSettings] = useState(() => loadSettings(activeDomain))
  // The dot is for a waiting update alone. An issue asking a question shows at the top of settings, not under … (issue #85).
  const settingsDot = updateReady
  const [product, setProduct] = useState<ProductState>(() => loadProductState(activeDomain, account.owner))
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const accountRef = useRef(account)
  accountRef.current = account
  const accountPush = useRef<ReturnType<typeof setTimeout>>(undefined)
  const install = useInstallPrompt()
  // The tour is for the personal space, and what setup typed for the chat waits until it is over.
  const guide = useGuide()
  const touring = activeDomain === 'personal' && currentStep(stepsFor(guide, settings.aiMode !== 'off'), guide) !== undefined
  // A transcript shared from the phone lands on #share before the hash effect normalizes it; capture it once.
  const [sharing, setSharing] = useState(() => typeof location !== 'undefined' && location.hash === '#share')
  // A journal entry on its way into the chat: attached to the next message once the chat opens.
  const [chatAttachment, setChatAttachment] = useState<Attachment>()
  /** A note or journal entry asked for from the new button, for the notes screen to open on. */
  const [noteStart, setNoteStart] = useState<NoteStart>()
  // A memory tapped in the chat, for the memories screen to open on (issue #79).
  const [memoryStart, setMemoryStart] = useState<string>()
  const noteStarted = useCallback(() => setNoteStart(undefined), [])
  // #chat/talk opens the chat already listening: the app shortcut and the android widget use it.
  const [talk, setTalk] = useState(() => typeof location !== 'undefined' && location.hash === talkHash)
  // Captured before the hash effect normalizes it, like the two above. Mail is personal, so the chat it opens is too.
  const [mailId, setMailId] = useState(() => typeof location === 'undefined' ? undefined : mailIdFromHash(location.hash))
  const [mailTask, setMailTask] = useState<MailTask | undefined>(() => {
    const id = typeof location === 'undefined' ? undefined : mailTaskIdFromHash(location.hash)
    return id ? { id } : undefined
  })
  const [editingTaskId, setEditingTaskId] = useState<string | undefined>(() => parseHash().taskId)
  // The list a task was opened from, to go back to when it is left: the tasks screen, or today.
  const taskFrom = useRef<View>('today')
  const noteTaskFrom = () => { if (view !== 'task') taskFrom.current = view === 'tasks' ? 'tasks' : 'today' }
  // A project open over the screen: its steps, or with `planning` the steps to work on today.
  const [projectOpen, setProjectOpen] = useState<{ id?: string; planning?: boolean }>()
  const [personalData, setPersonalData] = useState<PersonalGraphData>()
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    activeDomain === 'work' || configuredPersonalClientId() ? 'disconnected' : 'unconfigured',
  )
  const workBridge = useMemo(() => new WorkBridgeProvider(), [])
  const workSyncedAt = useRef(0)
  const personalSyncedAt = useRef(0)
  const personalSyncing = useRef(false)
  // Each personal task's record as it last stood, to tell which ones a change touched: only those are sent.
  const metaBase = useRef<Map<string, string> | undefined>(undefined)
  if (!metaBase.current) metaBase.current = metaSnapshot(tasks)
  const [accountName, setAccountName] = useState<string>()
  const [syncing, setSyncing] = useState(false)
  const [syncedAt, setSyncedAt] = useState(() => ({ personal: loadLastSync('personal'), work: loadLastSync('work') }))
  const [syncError, setSyncError] = useState<string>()
  const [calendarEvents, setCalendarEvents] = useState<CalendarBlock[]>([])
  const [calendarRead, setCalendarRead] = useState(false)
  const [, setMinute] = useState(0)
  const [heldEvents, setHeldEvents] = useState<Record<string, CalendarBlock>>({})
  // Each personal calendar read starts a longer one, for the calendar rules and the trips (issue #84).
  const [glances, setGlances] = useState(0)
  const [ahead, setAhead] = useState<{ events: CalendarBlock[]; window: { start: string; end: string }; rules: string; day: string }>()
  const [inboxCounts, setInboxCounts] = useState<InboxCounts>()
  const authStarted = useRef(false)
  const tasksRef = useRef(tasks)
  const productRef = useRef(product)
  productRef.current = product

  const currentDay = today()
  // The gap to the next event shrinks and the day ends as the clock moves, so the answer is taken again each minute.
  useEffect(() => {
    const timer = setInterval(() => setMinute((value) => value + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
  const pickedMin = keptPick(pick)
  // Nothing is suggested for extra time until a length is picked on today.
  const availableMin = pickedMin ?? 0
  // Trips read and write the HomeBase vault directly, with the same repo settings the chat uses.
  const tripVault = useMemo(() => {
    const config = { repo: normalizeRepo(settings.githubRepo), token: settings.githubToken.replace(/\s+/g, ''), branch: normalizeBranch(settings.vaultBranch) }
    return activeDomain === 'personal' && vaultConfigured(config) ? new GitHubVault(config) : undefined
  }, [activeDomain, settings.githubRepo, settings.githubToken, settings.vaultBranch])
  // Where he is and whether he is gone are kept with the personal settings, and the work space goes by them too.
  const wifi = useWifi()
  const [whereChanged, setWhereChanged] = useState(0)
  const where = useMemo(() => activeDomain === 'personal' ? settings : loadSettings('personal'), [activeDomain, settings, whereChanged])
  const currentPlace = placeNow(placeOverride, wifi, where.homeWifi, where.workWifi)
  // A place of his own the wifi says he is at (issue #82). A place picked by hand comes first, so then it is none.
  const known = useMemo(() => savedPlaces(where.places), [where.places])
  const spot = placeOverride ? undefined : spotFromWifi(wifi, known)
  const here = useMemo(() => ({ spot, known }), [spot, known])
  const gone = isGone(where.backOn, currentDay) ? where.backOn : undefined
  const openTasks = useMemo(() => tasks.filter((task) => task.domain === activeDomain && !isDoneToday(task, currentDay) && !task.storeType), [activeDomain, currentDay, tasks])
  // A personal repeating task with places is on today only at one of them. Work tasks are all at work and stay.
  const commitments = useMemo(() => todayCommitments(tasks, currentDay, activeDomain).filter((task) => activeDomain === 'work' || !task.recurrence || routineHere(task, currentPlace, here.spot, here.known)), [activeDomain, currentDay, currentPlace, here, tasks])
  // The overdue tasks that are not starred: today shows one row for them, which opens the retriage step.
  const toRetriage = useMemo(() => splitOverdue(commitments, currentDay).toRetriage, [commitments, currentDay])
  const [retriaging, setRetriaging] = useState(false)
  const weeklyCommitments = useMemo(() => thisWeekCommitments(tasks, currentDay, activeDomain), [activeDomain, currentDay, tasks])
  const plan = useMemo(() => buildNowPlan(openTasks, {
    domain: activeDomain,
    today: currentDay,
    availableMin,
    weeklyCapacityMin: WEEKLY_MIN[activeDomain],
    energy,
    place: energy === 'errand' ? 'out' : currentPlace,
    spot: energy === 'errand' ? undefined : here.spot,
    known: here.known,
  }), [activeDomain, availableMin, currentDay, currentPlace, energy, here, openTasks])
  const openEstimate = openTasks.reduce((sum, task) => sum + task.estimateMin, 0)
  const activeCommitment = [...product.commitments].reverse().find((item) => item.domain === activeDomain)
  const weekPaid = activeCommitment ? buildWeekReceipt(activeCommitment, product.activities.filter((item) => item.domain === activeDomain), product.dayOverrides).paid : false

  useEffect(() => {
    tasksRef.current = tasks
  }, [tasks])

  // The android widget mirrors the today card.
  useEffect(() => {
    void pushWidget(widgetSnapshot(activeDomain, commitments, currentDay, currentPlace, 5, here))
  }, [activeDomain, commitments, currentDay, currentPlace, here])

  // The android app holds every reminder still to come and gives it at its moment, open or not. Only the
  // personal space reads the tasks for them, so opening work never clears them. A repeating task's notifications
  // follow where he is, so they are sent again when the place changes, in work too, from the personal tasks last seen.
  const personalTasks = useRef<Task[] | undefined>(undefined)
  useEffect(() => {
    if (activeDomain === 'personal') personalTasks.current = tasks
    if (personalTasks.current) void pushReminders(phoneReminders(personalTasks.current, localMoment(), currentPlace, here))
  }, [activeDomain, tasks, currentPlace, here, currentDay])

  useEffect(() => {
    const clientId = configuredPersonalClientId()
    if (activeDomain !== 'personal' || !clientId || authStarted.current) return
    authStarted.current = true
    void createPersonalGraphData(clientId).then((data) => {
      setPersonalData(data)
      const account = data.auth.account()
      if (!account) return
      setAccountName(account.username)
      setConnectionStatus('connected')
      void syncPersonal(data)
    }).catch((error: unknown) => setSyncError(errorMessage(error)))
  }, [])

  // Sorting done on another device is read when the app comes back to the front, not only when it starts. A task
  // being written is left alone until it is saved.
  useEffect(() => {
    if (activeDomain !== 'personal' || !personalData || connectionStatus !== 'connected') return
    const onVisible = () => {
      if (document.visibilityState === 'visible' && view !== 'task' && Date.now() - personalSyncedAt.current > personalResyncAfterMs) void syncPersonal(personalData)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [activeDomain, personalData, connectionStatus, view])

  // The device log goes to the account when the app opens or is put away with new lines in it, and soon after a problem.
  useEffect(() => {
    if (!personalData || connectionStatus !== 'connected') return
    const send = () => { void sendDeviceLog(personalData.sidecar, personalData.events.deviceId(), aboutThisDevice()).catch(() => undefined) }
    const onHidden = () => { if (document.visibilityState === 'hidden') send() }
    send()
    document.addEventListener('visibilitychange', onHidden)
    const off = onDeviceProblem(send)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      off()
    }
  }, [personalData, connectionStatus])

  // The calendar rules and the trips read further than today's glance: back as far as a rule's task after its event,
  // ahead as far as one before it, and three months ahead for trips (issue #84). Read after each glance and when the
  // rules change, here rather than in the sync, so what is made goes to To Do with this render's connection.
  useEffect(() => {
    if (activeDomain !== 'personal' || !personalData || connectionStatus !== 'connected' || !glances) return
    const kept = settings.calendarRules
    const span = rulesWindow(calendarRules(kept), currentDay)
    const tripsEnd = addDays(currentDay, tripsAheadDays)
    const window = { start: span.start, end: span.end > tripsEnd ? span.end : tripsEnd }
    let live = true
    personalData.calendar.events(`${window.start}T00:00:00`, `${window.end}T00:00:00`).then(
      (events) => { if (live) setAhead({ events, window, rules: kept, day: currentDay }) },
      (error: unknown) => noteDevice('calendar', 'read ahead failed', { error: errorLine(error) }, true),
    )
    return () => { live = false }
  }, [activeDomain, personalData, connectionStatus, glances, settings.calendarRules, currentDay])

  // What the rules ask of the tasks, once the events read went by the rules as they stand.
  useEffect(() => {
    if (!ahead || activeDomain !== 'personal' || ahead.rules !== settings.calendarRules || !keptInToDo()) return
    const plan = reconcileRuleTasks({
      tasks: tasksRef.current, rules: calendarRules(ahead.rules), events: ahead.events, today: ahead.day, window: ahead.window,
      made: loadMadeRuleTasks(), makeId: () => newId('task'), now: new Date().toISOString(),
    })
    saveMadeRuleTasks(plan.made)
    applyRulePlan(plan)
  }, [ahead])

  // Upcoming trips in the calendar join trips, once each.
  useEffect(() => {
    if (!ahead || !tripVault || activeDomain !== 'personal') return
    const seen = loadSeenTripEvents()
    void importCalendarTrips(tripVault, ahead.events, ahead.day, seen).then(({ added, looked }) => {
      if (looked.length) saveSeenTripEvents([...seen.filter((id) => !looked.includes(id)), ...looked])
      if (added.length) noteDevice('trips', 'from calendar', { count: added.length })
    }, (error: unknown) => noteDevice('trips', 'from calendar failed', { error: errorLine(error) }, true))
  }, [ahead, tripVault])

  // Personal work in the background can go by the work pc's claude instead of the key (personalRelay.ts). Every
  // device may ask through the account's folder; one that has a bridge, the work pc, answers while it is open.
  const aiOff = settings.aiMode === 'off'
  useEffect(() => {
    if (!personalData || connectionStatus !== 'connected' || aiOff) return
    setRelayStore(personalData.sidecar)
    const stop = bridgeReachedBefore() ? answerWhileOpen(personalData.sidecar, new BridgeCompanionClient(), () => bridgeModelReady()) : undefined
    return () => {
      setRelayStore(undefined)
      stop?.()
    }
  }, [personalData, connectionStatus, aiOff])

  // Work tasks live in a file in the work vault, kept by the bridge; they are read on open and whenever the tab comes back after a while.
  useEffect(() => {
    if (activeDomain !== 'work') return
    void syncWork()
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - workSyncedAt.current > workResyncAfterMs) void syncWork()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(taskStorageKey(activeDomain), JSON.stringify(tasks.filter((task) => task.domain === activeDomain)))
    } catch {
      // Keep the in-memory experience usable if persistence is unavailable.
    }
  }, [tasks])

  useEffect(() => saveSettings(settings, activeDomain), [settings])

  useEffect(() => saveProductState(product, activeDomain), [product])
  // A repeating task changed here goes to the account, so every device has it.
  useEffect(() => { void sendRoutines() }, [tasks])
  // A slice rated or cleared here goes to the account at once; one that cannot is sent by the next sync.
  useEffect(() => { void sendRatings() }, [product.sliceRatings])

  // The body slice follows workout-tracker: pick up its summary on open and whenever the app comes back to the front.
  useEffect(() => {
    if (activeDomain !== 'personal') return
    const token = settings.trackerToken || readTrackerToken()
    if (token && !settings.trackerToken) setSettings((current) => current.trackerToken ? current : { ...current, trackerToken: token })
    const take = (summary: TrackerSummary | undefined) => setProduct((current) => {
      const next = newerSummary(current.bodyTracker, summary)
      return !next || JSON.stringify(current.bodyTracker) === JSON.stringify(next) ? current : { ...current, bodyTracker: next }
    })
    let asked = 0
    const read = () => {
      take(readTrackerSummary())
      if (!token || Date.now() - asked < 10 * 60_000) return
      asked = Date.now()
      void fetchTrackerSummary(token).then(take)
    }
    read()
    const onVisible = () => { if (document.visibilityState === 'visible') read() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [settings.trackerToken])

  // The rest slice reads the phone: fold in its sleep and screen time on open and whenever the app comes back to the front.
  useEffect(() => {
    if (activeDomain !== 'personal') return
    const read = () => void syncPhoneRest(setProduct, today())
    read()
    const onVisible = () => { if (document.visibilityState === 'visible') read() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [activeDomain])

  /** Set when the sort form moves on to the next task, for the address to follow without a new step back. */
  const sortingOn = useRef(false)

  function startAddingTask() {
    noteTaskFrom()
    setEditingTaskId(undefined)
    setView('task')
  }

  // A task being written is lost by a reload, so the app does not update itself under it.
  useEffect(() => (view === 'task' ? holdUpdates() : undefined), [view])

  // Once the handed-over message is in hand its link leaves the address, so a reload or the back button does not open it a second time.
  // This runs before the hash is brought in line with the view below, which would otherwise leave the link one step back.
  useEffect(() => {
    if (activeDomain === 'personal' && mailId && mailIdFromHash(location.hash)) history.replaceState(null, '', `${location.pathname}${location.search}#chat`)
  }, [mailId, activeDomain])

  // The same for a message handed over to make a task of: a reload opens an empty new task, not the email again.
  useEffect(() => {
    if (activeDomain === 'personal' && mailTask && mailTaskIdFromHash(location.hash)) history.replaceState(null, '', `${location.pathname}${location.search}#task`)
  }, [mailTask?.id, activeDomain])

  // The task from an email is let go with the form it filled.
  useEffect(() => {
    if (view !== 'task') setMailTask(undefined)
  }, [view])

  // The email is read and a task drafted from it once. Whatever goes wrong, the form still opens, to fill by hand.
  const taskMail = activeDomain === 'personal' && connectionStatus === 'connected' ? personalData?.mail : undefined
  const taskMailOff = connectionStatus !== 'connected' && (connectionStatus === 'unconfigured' || Boolean(personalData) || Boolean(syncError))
  const mailTaskOpen = mailTask && !mailTask.draft && !mailTask.problem ? mailTask.id : undefined
  useEffect(() => {
    if (!mailTaskOpen || activeDomain !== 'personal') return
    const failed = (problem: string) => setMailTask((current) => current?.id === mailTaskOpen && !current.draft ? { id: mailTaskOpen, problem } : current)
    if (!taskMail) {
      if (taskMailOff) failed('connect microsoft in settings to open that email')
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      cancelled = true
      noteDevice('mail task', 'timed out', undefined, true)
      failed('could not open that email')
    }, mailTaskWaitMs)
    void (async () => {
      try {
        const messages = await taskMail.thread(mailTaskOpen)
        const mail = attachMail(mailTaskOpen, messages)
        // The email rides on the task to read there: formatted when its html can be had, as plain text otherwise.
        const opened = messages.find((message) => message.id === mailTaskOpen) ?? messages[messages.length - 1]
        const html = await taskMail.html(mailTaskOpen).catch((error: unknown) => {
          noteDevice('mail task', 'no html', error instanceof Error ? error.name : 'error')
          return ''
        })
        const note = mailNote(mailTaskOpen, opened?.text ?? '', html)
        // He is looking at the form while this is read, so with a key it does not wait on the window at the work pc.
        const model = await guessModel('personal', settingsRef.current, undefined, undefined, true).catch(() => undefined)
        const projects = productRef.current.projects.filter((project) => project.domain === 'personal' && project.status === 'active')
        const draft = { ...await draftMailTask(mail, projects, model), mail: note }
        if (!cancelled) setMailTask((current) => current?.id === mailTaskOpen ? { id: mailTaskOpen, draft } : current)
      } catch (error) {
        noteDevice('mail task', 'read failed', error instanceof Error ? error.name : 'error', true)
        if (!cancelled) failed(`could not open that email: ${error instanceof Error ? error.message.toLowerCase() : 'something went wrong'}`)
      } finally {
        clearTimeout(timer)
      }
    })()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [mailTaskOpen, taskMail, taskMailOff, activeDomain])

  useEffect(() => {
    const desired = hashFor(view, editingTaskId)
    if (location.hash !== desired) {
      // The next task to sort takes the place of the one just dealt with, so back leaves sorting in one step.
      if (sortingOn.current) history.replaceState(null, '', desired)
      else history.pushState(null, '', desired)
    }
    if (sortingOn.current) {
      contentRef.current?.scrollTo(0, 0)
      window.scrollTo(0, 0)
    }
    sortingOn.current = false
  }, [view, editingTaskId])

  useEffect(() => {
    const onPop = () => {
      if (location.hash === talkHash) setTalk(true)
      const handed = mailIdFromHash(location.hash)
      if (handed) {
        setMailId(handed)
        // From the work space the personal one opens instead, and reads the message off the hash as it starts.
        if (activeDomain !== 'personal') onDomain('personal')
      }
      const task = mailTaskIdFromHash(location.hash)
      if (task) {
        setMailTask({ id: task })
        if (activeDomain !== 'personal') onDomain('personal')
      }
      const parsed = parseHash()
      setEditingTaskId(parsed.taskId)
      setView(parsed.view)
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('hashchange', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('hashchange', onPop)
    }
  }, [])

  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const query = matchMedia(dockedQuery)
    const update = () => setDocked(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  function commitTasks(next: Task[]): void {
    const scoped = next.filter((task) => task.domain === activeDomain)
    // Every path that moves a task's day passes through here, so this is where a bump is seen.
    recordBumps(activeDomain, bumpsBetween(tasksRef.current, scoped, currentDay), currentDay)
    tasksRef.current = scoped
    setTasks(scoped)
    try {
      localStorage.setItem(taskStorageKey(activeDomain), JSON.stringify(scoped))
    } catch {
      // Keep changes usable when storage is unavailable.
    }
  }

  /** Sends up every task record still waiting on this device, in one write. What cannot be sent stays waiting. */
  async function sendWaiting(data: PersonalGraphData): Promise<void> {
    const sent = loadWaiting()
    const entries = waitingEntries(sent, tasksRef.current)
    if (entries.length) {
      const now = new Date().toISOString()
      const here = new Map(tasksRef.current.map((task) => [task.id, task]))
      await data.events.append(entries, (event) => {
        if (event.entityType !== 'taskMeta') return true
        const task = here.get(event.entityId)
        return Boolean(task && keepsRecord(task, now))
      })
    }
    saveWaiting(afterSending(loadWaiting(), sent, tasksRef.current))
  }

  /** Only the tasks this change touched are marked and sent: see taskMetaSync. */
  async function persistPersonalMetadata(next: Task[], data = personalData): Promise<void> {
    if (activeDomain !== 'personal') return
    const changed = changedIds(metaBase.current ?? new Map(), next)
    metaBase.current = metaSnapshot(next)
    if (!changed.length) return
    const at = new Date().toISOString()
    saveWaiting({ ...loadWaiting(), ...Object.fromEntries(changed.map((id) => [id, at])) })
    if (!data || connectionStatus !== 'connected') return
    try {
      await sendWaiting(data)
      setSyncError(undefined)
    } catch (error) {
      setSyncError(errorMessage(error))
    }
  }

  /** The slice ratings the account is known to hold, as text by slice. Empty until the first sync has read them. */
  const ratingsSent = useRef<Map<string, string> | undefined>(undefined)

  async function sendRatings(data = personalData): Promise<void> {
    const sent = ratingsSent.current
    if (activeDomain !== 'personal' || !data || !sent || connectionStatus !== 'connected') return
    const unsent = productRef.current.sliceRatings.filter((rating) => sent.get(rating.domain) !== JSON.stringify(rating))
    if (!unsent.length) return
    try {
      await data.events.append(ratingEntries(unsent))
      for (const rating of unsent) sent.set(rating.domain, JSON.stringify(rating))
    } catch (error) {
      setSyncError(errorMessage(error))
    }
  }

  /** The repeating tasks the account is known to hold, as text by task. Empty until the first sync has read them. */
  const routinesSent = useRef<Map<string, string> | undefined>(undefined)

  async function sendRoutines(data = personalData): Promise<void> {
    const sent = routinesSent.current
    if (activeDomain !== 'personal' || !data || !sent || connectionStatus !== 'connected') return
    const unsent = routineRecords(tasksRef.current, loadGone('personal')).filter((record) => sent.get(record.id) !== JSON.stringify(record))
    if (!unsent.length) return
    try {
      await data.events.append(routineEntries(unsent))
      for (const record of unsent) sent.set(record.id, JSON.stringify(record))
    } catch (error) {
      setSyncError(errorMessage(error))
    }
  }

  /** A repeating task is one record in the account, deleted ones too, and the record made last stands on every device: see routine.ts. */
  function withAccountRoutines(tasks: Task[], remote: unknown[]): Task[] {
    const merged = mergeRoutines(tasks, loadGone('personal'), remote)
    saveGone(merged.gone, 'personal')
    const waiting = new Set(merged.unsent.map((record) => record.id))
    routinesSent.current = new Map(routineRecords(merged.tasks, merged.gone).filter((record) => !waiting.has(record.id)).map((record) => [record.id, JSON.stringify(record)]))
    return merged.tasks
  }

  /** His own percent for a slice is one record a slice in the account, and the newest stands on every device: see sliceRating. */
  async function syncRatings(data: PersonalGraphData, remote: unknown[]): Promise<void> {
    const { ratings, unsent } = mergeRatings(productRef.current.sliceRatings, remote)
    const waiting = new Set(unsent.map((rating) => rating.domain))
    ratingsSent.current = new Map(ratings.filter((rating) => !waiting.has(rating.domain)).map((rating) => [rating.domain, JSON.stringify(rating)]))
    if (JSON.stringify(ratings) !== JSON.stringify(productRef.current.sliceRatings)) {
      productRef.current = { ...productRef.current, sliceRatings: ratings }
      setProduct((current) => ({ ...current, sliceRatings: mergeRatings(current.sliceRatings, remote).ratings }))
    }
    await sendRatings(data)
  }

  /** Folds the account's settings.json into this device and pushes back whatever this device has that it lacks. */
  async function syncAccount(data: PersonalGraphData): Promise<void> {
    const now = new Date().toISOString()
    const remote = await data.sidecar.readJson<AccountFile>(accountFile)
    const merged = mergeAccountFile({ account: accountRef.current, settings: settingsRef.current }, remote, now)
    settingsRef.current = merged.settings
    setSettings(merged.settings)
    accountRef.current = merged.account
    onAccount(merged.account)
    if (merged.push) await data.sidecar.writeJson(accountFile, accountFileFrom(merged.account, merged.settings, merged.account.updatedAt ?? now))
  }

  async function pushAccount(): Promise<void> {
    if (!personalData || connectionStatus !== 'connected') return
    const personalSettings = activeDomain === 'personal' ? settingsRef.current : loadSettings('personal')
    const current = accountRef.current
    try {
      await personalData.sidecar.writeJson(accountFile, accountFileFrom(current, personalSettings, current.updatedAt ?? new Date().toISOString()))
    } catch (error) {
      setSyncError(errorMessage(error))
    }
  }

  /** A change made here: it is now the newest copy, and goes up once typing settles. */
  function markAccountChanged(next: DeviceAccount = accountRef.current): void {
    const stamped = { ...next, updatedAt: new Date().toISOString() }
    accountRef.current = stamped
    onAccount(stamped)
    clearTimeout(accountPush.current)
    accountPush.current = setTimeout(() => void pushAccount(), accountPushDelayMs)
  }

  function changeSettings(update: SetStateAction<AppSettings>): void {
    setSettings((current) => {
      const next = typeof update === 'function' ? update(current) : update
      settingsRef.current = next
      return next
    })
    if (activeDomain === 'personal') markAccountChanged()
  }

  /** Sets the day back from being gone; today's date ends it. */
  function setBackOn(backOn: string): void {
    if (activeDomain === 'personal') return changeSettings((current) => ({ ...current, backOn }))
    saveSettings({ ...loadSettings('personal'), backOn }, 'personal')
    setWhereChanged((value) => value + 1)
    markAccountChanged()
  }

  /** Only a sync that brought the tasks in counts; a failed one leaves the last time standing. */
  function markSynced(domain: Domain): void {
    const at = Date.now()
    saveLastSync(domain, at)
    setSyncedAt((current) => ({ ...current, [domain]: at }))
  }

  /** `reconnect` is for a sync the user asked for: an expired sign-in opens microsoft again instead of failing. */
  async function syncPersonal(data = personalData, reconnect = false): Promise<void> {
    if (activeDomain !== 'personal' || !data || personalSyncing.current) return
    personalSyncing.current = true
    personalSyncedAt.current = Date.now()
    setSyncing(true)
    setSyncError(undefined)
    if (reconnect) {
      try {
        await data.auth.accessToken(true)
      } catch (error) {
        setSyncError(errorMessage(error))
        setSyncing(false)
        personalSyncing.current = false
        return
      }
    }
    try {
      await syncAccount(data)
    } catch (error) {
      setSyncError(errorMessage(error))
    }
    try {
      await sendWrites(data)
      const [listed, replay] = await Promise.all([data.tasks.listTasks(), data.events.replay()])
      // What is still waiting to go up stands over what To Do holds, and a task it has not been given stays.
      const writes = loadTaskWrites()
      const providerTasks = withWaitingChanges(listed, writes)
      await syncRatings(data, Object.values(replay.state.sliceRating ?? {}))
      const current = tasksRef.current
      const now = new Date().toISOString()
      const { metadata, unsent } = reconcileMeta(Object.values(replay.state.taskMeta ?? {}) as TaskMeta[], current, loadWaiting(), now)
      const personal = withAccountRoutines(mergePersonalTasks(providerTasks, metadata, current, now, waitingCreates(writes)), Object.values(replay.state.routine ?? {}))
      commitTasks(personal)
      markSynced('personal')
      metaBase.current = metaSnapshot(personal)
      // A task sorted here that the account has not heard of goes up now, with anything that was waiting.
      const kept = new Set(personal.map((task) => task.id))
      saveWaiting({ ...Object.fromEntries(unsent.filter((id) => kept.has(id)).map((id) => [id, now])), ...loadWaiting() })
      await sendWaiting(data)
      await sendRoutines(data)
    } catch (error) {
      setSyncError(errorMessage(error))
    } finally {
      setSyncing(false)
      personalSyncing.current = false
    }
    await syncGlance(data)
  }

  /** The work calendar is a glance like the personal one: its failure is said, and never blocks the task sync. */
  async function syncWorkCalendar(): Promise<void> {
    try {
      setCalendarEvents(await workBridge.events(currentDay, addDays(currentDay, 7)))
      setCalendarRead(true)
      await reconcileBlocks(workBridge)
    } catch (error) {
      setSyncError(`calendar: ${workErrorMessage(error)}`)
    }
  }

  async function syncWork(): Promise<void> {
    if (activeDomain !== 'work') return
    setSyncing(true)
    setSyncError(undefined)
    try {
      const remote = await workBridge.listTasks()
      commitTasks(mergeWorkTasks(remote, tasksRef.current))
      workSyncedAt.current = Date.now()
      markSynced('work')
      setConnectionStatus('connected')
      setAccountName('kept on the work pc, through the work bridge')
      void syncWorkCalendar()
    } catch (error) {
      setConnectionStatus('disconnected')
      setSyncError(workErrorMessage(error))
    } finally {
      setSyncing(false)
    }
  }

  /** The active space's remote task list when it is reachable: To Do for personal, the bridge's own list for work. */
  function remoteTasks(): TaskProvider | undefined {
    if (connectionStatus !== 'connected') return undefined
    return activeDomain === 'personal' ? personalData?.tasks : workBridge
  }

  /** Whether this device's personal tasks are kept in To Do, reachable right now or not. */
  function keptInToDo(): boolean {
    return activeDomain === 'personal' && Boolean(personalData?.auth.account())
  }

  /**
   * Sends what the personal tasks still owe To Do (see taskWrites). A task To Do has just made takes its id here, with
   * everything chosen for it since.
   */
  async function sendWrites(data = personalData): Promise<void> {
    if (activeDomain !== 'personal' || !data?.auth.account()) return
    try {
      await sendTaskWrites({
        remote: data.tasks,
        listId: () => data.tasks.defaultListId(),
        task: (id) => tasksRef.current.find((task) => task.id === id),
        created: (localId, made) => {
          const next = tasksRef.current.filter((task) => task.id !== made.id).map((task) => task.id === localId
            ? { ...task, id: made.id, taskId: made.id, providerListId: made.providerListId, createdAt: made.createdAt }
            : task)
          commitTasks(next)
          void persistPersonalMetadata(next, data)
        },
        dropped: (kind, error) => noteDevice('tasks', 'write given up on', { kind, error: errorLine(error) }, true),
      })
    } catch (error) {
      reportSync(error)
    }
  }

  /** A change to a personal task that To Do holds: written down first, sent after, so it waits when it cannot go. */
  function oweToDo(change: (writes: ReturnType<typeof loadTaskWrites>, at: string) => ReturnType<typeof loadTaskWrites>): void {
    saveTaskWrites(change(loadTaskWrites(), new Date().toISOString()))
    void sendWrites()
  }

  function reportSync(error: unknown): void {
    setSyncError(activeDomain === 'work' ? workErrorMessage(error) : errorMessage(error))
  }

  /** Calendar and inbox are read-only glances: their failure never blocks the task sync. */
  async function syncGlance(data: PersonalGraphData): Promise<void> {
    const start = `${currentDay}T00:00:00`
    const end = `${addDays(currentDay, 7)}T00:00:00`
    const [events, counts] = await Promise.allSettled([data.calendar.events(start, end), data.mail.inboxCounts()])
    if (events.status === 'fulfilled') { setCalendarEvents(events.value); setCalendarRead(true); setGlances((count) => count + 1) }
    if (counts.status === 'fulfilled') setInboxCounts(counts.value)
    const failure = [events, counts].find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (failure) setSyncError((current) => current ?? errorMessage(failure.reason))
    await reconcileHeldGoals(data)
    await reconcileBlocks(data.calendar)
  }

  async function reconcileHeldGoals(data: PersonalGraphData): Promise<void> {
    const held = productRef.current.goals.filter((goal) => goal.domain === 'personal' && goal.status === 'active' && goal.calendarEventId)
    if (!held.length) return
    const found: Record<string, CalendarBlock> = {}
    for (const goal of held) {
      let event: CalendarBlock | undefined
      try {
        event = await data.calendar.event(goal.calendarEventId!)
      } catch (error) {
        setSyncError((current) => current ?? errorMessage(error))
        continue
      }
      const change = reconcileHeldGoal(goal, event)
      if (event) found[goal.id] = event
      // Passing the event id along marks this as a read-back, so updateGoal does not write the day to the calendar again.
      if (change.kind === 'moved') updateGoal(goal.id, { scheduledOn: change.scheduledOn, calendarEventId: goal.calendarEventId })
      if (change.kind === 'released') updateGoal(goal.id, { calendarEventId: undefined })
    }
    setHeldEvents(found)
  }

  async function holdGoal(id: string): Promise<void> {
    const goal = productRef.current.goals.find((item) => item.id === id && item.domain === activeDomain)
    if (!goal || goal.shape !== 'block' || !goal.scheduledOn) throw new Error('pick a date before holding it in the calendar')
    if (!personalData || connectionStatus !== 'connected') throw new Error('connect microsoft to hold a block in the calendar')
    if (goal.calendarEventId) return
    const window = blockWindow(goal.scheduledOn)
    const event = await personalData.calendar.createReservedBlock(goal.title, window.start, window.end, 'held by my brain. move the hour here; the day comes back to the app.')
    setHeldEvents((current) => ({ ...current, [goal.id]: event }))
    updateGoal(id, { calendarEventId: event.id })
  }

  async function releaseGoal(id: string): Promise<void> {
    const goal = productRef.current.goals.find((item) => item.id === id && item.domain === activeDomain)
    if (!goal?.calendarEventId) return
    if (personalData && connectionStatus === 'connected') await personalData.calendar.deleteEvent(goal.calendarEventId)
    setHeldEvents((current) => { const next = { ...current }; delete next[goal.id]; return next })
    updateGoal(id, { calendarEventId: undefined })
  }

  /** Changes the saved state at once, for a caller that reads it back before the next draw. */
  function applyProduct(change: (state: ProductState) => ProductState): void {
    productRef.current = change(productRef.current)
    setProduct(change)
  }

  /** This space's calendar while it can be written: Microsoft for personal, Outlook through the bridge for work. */
  function blockCalendar(): BlockCalendar | undefined {
    if (connectionStatus !== 'connected') return undefined
    return activeDomain === 'personal' ? personalData?.calendar : workBridge
  }

  const noCalendar = () => new Error(activeDomain === 'work' ? 'start the work bridge to block time' : 'connect microsoft to block time')

  /** Writes a busy event for a task or a project into this space's calendar, and keeps what is needed to take it back. */
  async function blockTime(input: BlockInput): Promise<TimeBlock> {
    const problem = blockProblem(input)
    if (problem) throw new Error(problem)
    const calendar = blockCalendar()
    if (!calendar) throw noCalendar()
    const span = blockSpan(input.start, input.minutes)
    const event = await calendar.createBlock(input.title.trim(), span.start, span.end)
    // A task or project the block names has to be one of this space's own.
    const taskId = tasksRef.current.some((task) => task.id === input.taskId && task.domain === activeDomain) ? input.taskId : undefined
    const projectId = productRef.current.projects.some((project) => project.id === input.projectId && project.domain === activeDomain) ? input.projectId : undefined
    const block: TimeBlock = { id: newId('block'), domain: activeDomain, title: input.title.trim(), start: event.start, end: event.end, eventId: event.id, ...(taskId ? { taskId } : {}), ...(projectId ? { projectId } : {}), ...(event.webLink ? { webLink: event.webLink } : {}) }
    applyProduct((current) => ({ ...current, timeBlocks: [...current.timeBlocks, block] }))
    setCalendarEvents((current) => [...current, event].sort((a, b) => a.start.localeCompare(b.start)))
    return block
  }

  async function unblockTime(id: string): Promise<void> {
    const block = productRef.current.timeBlocks.find((item) => item.id === id && item.domain === activeDomain)
    if (!block) return
    const calendar = blockCalendar()
    if (!calendar) throw noCalendar()
    await calendar.deleteEvent(block.eventId)
    applyProduct((current) => ({ ...current, timeBlocks: current.timeBlocks.filter((item) => item.id !== id) }))
    setCalendarEvents((current) => current.filter((event) => !event.id.startsWith(block.eventId)))
  }

  /** A task that is done or gone, and a project that is finished, give the time blocked for them back. */
  function releaseBlocks(target: { taskId?: string; projectId?: string }): void {
    for (const block of blocksFor(productRef.current.timeBlocks.filter((item) => item.domain === activeDomain), target)) holdAction(() => unblockTime(block.id))
  }

  /** A block moved in the calendar comes back with its new time; one deleted there is gone here too. */
  async function reconcileBlocks(calendar: BlockCalendar): Promise<void> {
    for (const block of productRef.current.timeBlocks.filter((item) => item.domain === activeDomain)) {
      try {
        const change = reconcileBlock(block, await calendar.event(block.eventId))
        if (change.kind !== 'unchanged') applyProduct((current) => withBlockChange(current, block.id, change))
      } catch (error) {
        setSyncError((current) => current ?? errorMessage(error))
      }
    }
  }

  function toggleStep(stepId: string): void {
    applyProduct((current) => withStepToggled(current, stepId, new Date().toISOString(), () => newId('activity')))
  }

  /**
   * A finished project gives its blocked time back. A one-off leaves the lists and drops the steps it never got
   * to; a standing one stays, reads done and keeps all its work until it is reopened (`withProjectDone`).
   */
  function finishProject(id: string): void {
    releaseBlocks({ projectId: id })
    applyProduct((current) => withProjectDone(current, id))
  }

  function reopenProject(id: string): void {
    applyProduct((current) => withProjectReopened(current, id))
  }

  const ownProject = (id: string) => productRef.current.projects.some((project) => project.id === id && project.domain === activeDomain)
  const stepSummaries = (projectId: string) => stepsOf(productRef.current, projectId).map((step) => summarizeStep(step, currentDay))
  /** The way back for a change to one project's steps: its steps as they were, the rest left alone. */
  function stepsUndo(projectId: string): () => void {
    const before = stepsOf(productRef.current, projectId)
    return () => applyProduct((current) => ({ ...current, projectSteps: [...current.projectSteps.filter((step) => step.projectId !== projectId), ...before] }))
  }

  function holdAction(action: () => Promise<void>): void {
    void action().then(() => setSyncError(undefined)).catch((error: unknown) => setSyncError(errorMessage(error)))
  }

  async function connectPersonal(): Promise<void> {
    setSyncing(true)
    setSyncError(undefined)
    try {
      const clientId = configuredPersonalClientId()
      if (!clientId) throw new Error('microsoft app id is not configured')
      const data = personalData ?? await createPersonalGraphData(clientId)
      setPersonalData(data)
      const account = await data.auth.signIn()
      setAccountName(account.username)
      setConnectionStatus('connected')
      await syncPersonal(data)
    } catch (error) {
      setSyncError(errorMessage(error))
      setSyncing(false)
    }
  }

  async function disconnectPersonal(): Promise<void> {
    if (!personalData) return
    setSyncing(true)
    try {
      await personalData.auth.signOut()
      setConnectionStatus('disconnected')
      setAccountName(undefined)
      setSyncError(undefined)
    } catch (error) {
      setSyncError(errorMessage(error))
    } finally {
      setSyncing(false)
    }
  }

  function addTask(task: Task) {
    if (task.domain !== activeDomain) return
    insertTask(task)
    if (task.storeType) {
      setActiveStore(task.storeType)
      setView('stores')
    } else {
      setView(taskFrom.current)
    }
  }

  function insertTask(task: Task) {
    if (task.domain !== activeDomain) return
    const localNext = [...tasksRef.current, task]
    commitTasks(localNext)
    if (keptInToDo() && !task.recurrence) {
      void persistPersonalMetadata(localNext)
      oweToDo((writes, at) => withCreate(writes, task.id, at))
      return
    }
    const remote = remoteTasks()
    if (remote && !task.recurrence) {
      void (async () => {
        try {
          const listId = activeDomain === 'personal' && personalData ? await personalData.tasks.defaultListId() : workTaskList
          const created = await remote.createTask(listId, task)
          const next = tasksRef.current.map((item) => item.id === task.id ? { ...item, ...created, taskId: created.id } : item)
          commitTasks(next)
          await persistPersonalMetadata(next)
        } catch (error) {
          reportSync(error)
        }
      })()
    } else {
      void persistPersonalMetadata(localNext)
    }
  }

  /** A whole list for the stores screen at once. To Do is given them one at a time, so a long list is not turned away for coming too fast. */
  function insertStoreItems(items: Task[]) {
    const mine = items.filter((item) => item.domain === activeDomain && item.storeType)
    if (!mine.length) return
    const localNext = [...tasksRef.current, ...mine]
    commitTasks(localNext)
    if (keptInToDo()) {
      void persistPersonalMetadata(localNext)
      // Sent one at a time, so a long list is not turned away for coming too fast; one the list had ticked off is closed there too.
      oweToDo((writes, at) => mine.reduce((all, item, index) => withCreate(all, item.id, `${at}.${String(index).padStart(4, '0')}`), writes))
      return
    }
    const remote = remoteTasks()
    if (!remote) { void persistPersonalMetadata(localNext); return }
    void (async () => {
      try {
        const listId = activeDomain === 'personal' && personalData ? await personalData.tasks.defaultListId() : workTaskList
        for (const item of mine) {
          const made = await remote.createTask(listId, item)
          // To Do makes every task open; one the list had ticked off is closed there as it is here.
          const created = item.completed ? await remote.updateTask(made, { completed: true }) : made
          commitTasks(tasksRef.current.map((task) => task.id === item.id ? { ...task, ...created, completed: task.completed, taskId: created.id } : task))
        }
        await persistPersonalMetadata(tasksRef.current)
      } catch (error) {
        reportSync(error)
      }
    })()
  }

  function completeTask(id: string) {
    const task = tasksRef.current.find((item) => item.id === id)
    if (!task) return undefined
    if (isDoneToday(task, currentDay)) return { id, title: task.title, alreadyDone: true }
    toggleComplete(id)
    return { id, title: task.title, alreadyDone: false }
  }

  function reopenTask(id: string) {
    const task = tasksRef.current.find((item) => item.id === id)
    if (!task || !isDoneToday(task, currentDay)) return
    toggleComplete(id)
    // The completion also left a mark on the week; undoing takes that back too.
    if (!task.recurrence) {
      setProduct((current) => {
        const at = current.activities.map((item) => item.kind === 'task-completed' && item.taskId === id).lastIndexOf(true)
        return at < 0 ? current : { ...current, activities: current.activities.filter((_, index) => index !== at) }
      })
    }
  }

  function removeTask(id: string): Task | undefined {
    const previous = tasksRef.current.find((task) => task.id === id)
    if (!previous) return undefined
    // A deleted repeating task is written down, so it is not seeded again here or brought back by another device.
    if (previous.recurrence) saveGone({ ...loadGone(activeDomain), [id]: new Date().toISOString() }, activeDomain)
    commitTasks(tasksRef.current.filter((task) => task.id !== id))
    releaseBlocks({ taskId: id })
    // Neither adapter deletes; completing the task remotely keeps it from syncing back.
    if (keptInToDo()) {
      oweToDo((writes, at) => withDelete(writes, previous, at))
      return previous
    }
    const remote = remoteTasks()
    if (remote && previous.providerListId && !previous.completed) {
      void remote.updateTask(previous, { completed: true }).catch((error: unknown) => reportSync(error))
    }
    return previous
  }

  /**
   * Makes, moves and takes away the tasks the calendar rules ask for (issue #84), the way any personal task is: written
   * down first and sent to To Do after. A task open on the screen is left alone until it is saved.
   */
  function applyRulePlan(plan: RulePlan): void {
    const editing = view === 'task' ? editingTaskId : undefined
    const remove = plan.remove.filter((id) => id !== editing)
    const move = plan.move.filter((item) => item.id !== editing)
    for (const id of remove) removeTask(id)
    if (move.length) {
      const before = tasksRef.current
      const moves = new Map(move.map((item) => [item.id, item]))
      const next = before.map((task) => { const item = moves.get(task.id); return item ? { ...task, title: item.title, dueDate: item.dueDate, fromEvent: item.fromEvent } : task })
      commitTasks(next)
      void persistPersonalMetadata(next)
      oweToDo((writes, at) => before.reduce((all, previous) => {
        const item = moves.get(previous.id)
        return item && (item.title !== previous.title || item.dueDate !== previous.dueDate) ? withChange(all, previous, { title: item.title, dueDate: item.dueDate }, at) : all
      }, writes))
    }
    for (const task of plan.create) insertTask(task)
    if (plan.create.length || move.length || remove.length) noteDevice('calendar rules', 'tasks', { made: plan.create.length, moved: move.length, removed: remove.length })
  }

  function restoreTask(task: Task) {
    if (task.domain !== activeDomain || tasksRef.current.some((item) => item.id === task.id)) return
    if (task.recurrence) {
      const { [task.id]: _back, ...gone } = loadGone(activeDomain)
      saveGone(gone, activeDomain)
      task = { ...task, changedAt: new Date().toISOString() }
    }
    commitTasks([...tasksRef.current, task])
    if (keptInToDo()) {
      // One To Do never had is made there again; one it has is opened again.
      oweToDo((writes, at) => task.providerListId ? (task.completed ? writes : withChange(writes, task, { completed: false }, at)) : task.recurrence ? writes : withCreate(writes, task.id, at))
      return
    }
    const remote = remoteTasks()
    if (remote && task.providerListId && !task.completed) {
      void remote.updateTask({ ...task, completed: true }, { completed: false }).catch((error: unknown) => reportSync(error))
    }
  }

  function addGoal(input: Parameters<CompanionActions['addGoal']>[0]) {
    const goal = companionGoal(activeDomain, input)
    setProduct((current) => ({ ...current, goals: [...current.goals, goal] }))
    productRef.current = { ...productRef.current, goals: [...productRef.current.goals, goal] }
    return summarizeGoal(goal)
  }

  function removeGoal(id: string) {
    const existing = productRef.current.goals.find((goal) => goal.id === id && goal.domain === activeDomain)
    if (!existing) return
    const apply = (goals: Goal[]) => goals.filter((goal) => goal.id !== id)
    setProduct((current) => ({ ...current, goals: apply(current.goals) }))
    productRef.current = { ...productRef.current, goals: apply(productRef.current.goals) }
    if (existing.calendarEventId && personalData && connectionStatus === 'connected') {
      void personalData.calendar.deleteEvent(existing.calendarEventId).catch((error: unknown) => setSyncError(errorMessage(error)))
    }
  }

  function updateGoal(id: string, changes: GoalChanges | GoalEdit) {
    const existing = productRef.current.goals.find((goal) => goal.id === id && goal.domain === activeDomain)
    if (!existing) return undefined
    const revisions = [...existing.revisions]
    if (changes.targetDate !== undefined && changes.targetDate !== existing.targetDate) revisions.push({ on: currentDay, field: 'date', from: existing.targetDate ?? '', to: changes.targetDate })
    if ('scheduledOn' in changes && changes.scheduledOn !== existing.scheduledOn) revisions.push({ on: currentDay, field: 'date', from: existing.scheduledOn ?? '', to: changes.scheduledOn ?? '' })
    if (changes.hoursCommitted !== undefined && changes.hoursCommitted !== existing.hoursCommitted) revisions.push({ on: currentDay, field: 'hours', from: existing.hoursCommitted ?? 0, to: changes.hoursCommitted })
    const updated: Goal = { ...existing, ...changes, revisions }
    const apply = (goals: Goal[]) => goals.map((goal) => goal.id === id ? updated : goal)
    setProduct((current) => ({ ...current, goals: apply(current.goals) }))
    productRef.current = { ...productRef.current, goals: apply(productRef.current.goals) }
    const movedHold = 'scheduledOn' in changes && changes.scheduledOn && changes.scheduledOn !== existing.scheduledOn && existing.calendarEventId && !('calendarEventId' in changes)
    if (movedHold && personalData && connectionStatus === 'connected') {
      void personalData.calendar.moveEventToDay(existing.calendarEventId!, changes.scheduledOn!)
        .then((event) => { if (event) setHeldEvents((current) => ({ ...current, [id]: event })) })
        .catch((error: unknown) => setSyncError(errorMessage(error)))
    }
    if (updated.status !== 'active' && existing.calendarEventId && personalData && connectionStatus === 'connected') {
      void personalData.calendar.deleteEvent(existing.calendarEventId).catch((error: unknown) => setSyncError(errorMessage(error)))
    }
    return summarizeGoal(updated)
  }

  const companionActions: CompanionActions = {
    listTasks: (options) => tasksRef.current.filter((task) => task.domain === activeDomain && !task.storeType && (options?.includeCompleted || !isDoneToday(task, currentDay))).map(summarizeTask),
    findTask: (id) => { const task = tasksRef.current.find((item) => item.id === id && item.domain === activeDomain); return task ? summarizeTask(task) : undefined },
    createTask: (input) => {
      // A project the model names has to be one of this space's own.
      const projectId = product.projects.some((project) => project.id === input.projectId && project.domain === activeDomain) ? input.projectId : undefined
      const task = companionTask(activeDomain, { ...input, projectId }, currentDay)
      insertTask(task)
      return summarizeTask(task)
    },
    completeTask,
    reopenTask,
    removeTask,
    restoreTask,
    listGoals: () => productRef.current.goals.filter((goal) => goal.domain === activeDomain && goal.status === 'active').map(summarizeGoal),
    findGoal: (id) => { const goal = productRef.current.goals.find((item) => item.id === id && item.domain === activeDomain); return goal ? summarizeGoal(goal) : undefined },
    addGoal,
    updateGoal,
    removeGoal,
    listProjects: () => productRef.current.projects.filter((project) => project.domain === activeDomain && project.status === 'active').map(summarizeProject),
    listProjectSteps: (projectId) => ownProject(projectId) ? stepSummaries(projectId) : undefined,
    setProjectSteps: (projectId, steps) => {
      if (!ownProject(projectId)) return undefined
      const undo = stepsUndo(projectId)
      applyProduct((current) => withOpenSteps(current, projectId, steps, () => newId('step')))
      return { steps: stepSummaries(projectId), undo }
    },
    planProjectSession: (projectId, stepIds) => {
      if (!ownProject(projectId)) return undefined
      const undo = stepsUndo(projectId)
      applyProduct((current) => withSession(current, projectId, stepIds, currentDay))
      return { steps: stepSummaries(projectId), undo }
    },
    ...(blockCalendar() ? { blockTime: async (input: BlockInput) => summarizeBlock(await blockTime(input)), unblockTime } : {}),
    listCalendar: () => activeDomain === 'personal' ? calendarEvents : [],
    holdGoal: async (id) => { await holdGoal(id); return summarizeGoal(productRef.current.goals.find((goal) => goal.id === id)!) },
    releaseGoal,
    ...(activeDomain === 'personal' ? {
      recordMoney: (figures, accounts) => {
        const before = productRef.current.moneySnapshots
        setProduct((current) => withMoneyReading(current, currentDay, figures, accounts))
        return { saved: Object.keys(figures), undo: () => setProduct((current) => ({ ...current, moneySnapshots: before })) }
      },
      listProgress: () => progressItems(productRef.current, currentDay),
      moveProgressItem: (kind, id, place) => {
        const before = productRef.current
        const item = progressItems(before, currentDay).find((entry) => entry.kind === kind && entry.id === id)
        if (!item) return undefined
        const context = { projects: before.projects, activities: before.activities }
        applyProduct((current) => kind === 'thing' ? withThingIn(current, id, place, currentDay, context) : withChallengeIn(current, id, place, currentDay, context))
        const moved = progressItems(productRef.current, currentDay).find((entry) => entry.kind === kind && entry.id === id) ?? item
        // Undo puts back only the records this move touched, so changes made in between stay.
        const restore = <Item extends { id: string }>(now: Item[], was: Item[]) => now.map((entry) => was.find((old) => old.id === entry.id) ?? entry)
        const was = { areaThings: before.areaThings.filter((entry) => kind === 'thing' && entry.id === id), areaChallenges: before.areaChallenges.filter((entry) => kind === 'challenge' ? entry.id === id : entry.thingId === id), areaLogs: before.areaLogs.filter((entry) => kind === 'thing' && entry.thingId === id) }
        return { item: moved, from: item.slice, undo: () => applyProduct((current) => ({ ...current, areaThings: restore(current.areaThings, was.areaThings), areaChallenges: restore(current.areaChallenges, was.areaChallenges), areaLogs: restore(current.areaLogs, was.areaLogs) })) }
      },
    } satisfies Partial<CompanionActions> : {}),
    todaySummary: () => buildPlanSummary({ today: currentDay, domain: activeDomain, tasks: tasksRef.current, commitments, weeklyCommitments, plan, goals: productRef.current.goals, projects: productRef.current.projects, calendar: activeDomain === 'personal' ? eventsOn(calendarEvents, currentDay) : [], pickedMin: keptPick(pick), freeNow: timeNow(calendarRead ? calendarEvents : undefined), money: activeDomain === 'personal' ? moneyBriefing(productRef.current.moneyGoals, productRef.current.moneySnapshots, currentDay) : undefined }),
  }

  function editTask(id: string) {
    // A project's step on today opens its project, where steps are changed.
    const stepId = stepIdOf(id)
    if (stepId) {
      const step = productRef.current.projectSteps.find((item) => item.id === stepId)
      if (step) setProjectOpen({ id: step.projectId })
      return
    }
    noteTaskFrom()
    setEditingTaskId(id)
    setView('task')
  }

  /** Where the sort form goes once its task is dealt with, read before the task leaves the list. */
  function afterTask(id: string): string | undefined {
    if (view !== 'task') return undefined
    return nextToSort(tasksRef.current.filter((task) => task.domain === activeDomain && toSort(task)), id)
  }

  /** Leaves a task that is dealt with: on to the next one to sort while sorting, back to the list it was opened from otherwise. */
  function leaveTask(next: string | undefined) {
    if (next) {
      sortingOn.current = true
      setEditingTaskId(next)
      return
    }
    setEditingTaskId(undefined)
    setView(taskFrom.current)
  }

  function deleteTask(id: string) {
    const next = afterTask(id)
    if (!removeTask(id)) return
    leaveTask(next)
  }

  function finishTask(id: string) {
    const next = afterTask(id)
    completeTask(id)
    leaveTask(next)
  }

  function delegateTask(id: string): void {
    const source = tasksRef.current.find((task) => task.id === id)
    if (!source) return
    const after = afterTask(id)
    const next = tasksRef.current.map((task) => task.id === id ? { ...task, kind: 'delegated' as const, metadataComplete: true } : task)
    commitTasks(next)
    void persistPersonalMetadata(next)
    setProduct((current) => ({ ...current, delegations: [...current.delegations, {
      id: crypto.randomUUID(), domain: source.domain, title: source.title, assignee: '', askedOn: currentDay,
      checkBackOn: currentDay, status: 'asked',
    }] }))
    leaveTask(after)
  }

  function updateTask(updated: Task) {
    if (updated.domain !== activeDomain) return
    const previous = tasksRef.current.find((task) => task.id === updated.id)
    const after = afterTask(updated.id)
    const next = tasksRef.current.map((task) => task.id === updated.id ? updated : task)
    commitTasks(next)
    void persistPersonalMetadata(next)
    const remote = keptInToDo() ? undefined : remoteTasks()
    if (keptInToDo() && previous && (updated.title !== previous.title || updated.dueDate !== previous.dueDate)) {
      oweToDo((writes, at) => withChange(writes, previous, { title: updated.title, dueDate: updated.dueDate }, at))
    }
    if (remote && previous?.providerListId) {
      const changes = { title: updated.title, dueDate: updated.dueDate }
      void remote.updateTask(previous, activeDomain === 'work' ? { ...changes, notes: updated.notes ?? '' } : changes)
        .catch((error: unknown) => reportSync(error))
    }
    leaveTask(after)
  }

  /** Saves several tasks changed together, from the retriage step, and stays where it is. */
  function updateTasks(changed: Task[]) {
    const byId = new Map(changed.filter((task) => task.domain === activeDomain).map((task) => [task.id, task]))
    if (!byId.size) return
    const before = tasksRef.current
    const next = before.map((task) => byId.get(task.id) ?? task)
    commitTasks(next)
    void persistPersonalMetadata(next)
    const remote = keptInToDo() ? undefined : remoteTasks()
    if (keptInToDo()) {
      oweToDo((writes, at) => before.reduce((all, previous) => {
        const updated = byId.get(previous.id)
        return updated && updated.dueDate !== previous.dueDate ? withChange(all, previous, { dueDate: updated.dueDate }, at) : all
      }, writes))
    }
    if (remote) {
      for (const previous of before) {
        const updated = byId.get(previous.id)
        if (!updated || !previous.providerListId || updated.dueDate === previous.dueDate) continue
        void remote.updateTask(previous, { dueDate: updated.dueDate }).catch((error: unknown) => reportSync(error))
      }
    }
    if (!splitOverdue(todayCommitments(next, currentDay, activeDomain), currentDay).toRetriage.length) setRetriaging(false)
  }

  /** Moves an online item to needed, ordered or arrived. Arriving and coming back from it go through the tick, as any bought item does. */
  function setOrderState(id: string, state: OrderState) {
    const previous = tasksRef.current.find((task) => task.id === id)
    if (!previous) return
    const wanted = withOrderState(previous, state)
    if (Boolean(previous.ordered) !== Boolean(wanted.ordered)) {
      const next = tasksRef.current.map((task) => task.id === id ? { ...task, ordered: wanted.ordered } : task)
      commitTasks(next)
      void persistPersonalMetadata(next)
    }
    if (previous.completed !== wanted.completed) toggleComplete(id)
  }

  /** Puts a store item on another store's list or takes it off (issue #74). Kept in the account's record like ordered, so every device sees it. */
  function toggleItemStore(id: string, store: StoreType) {
    const previous = tasksRef.current.find((task) => task.id === id)
    if (!previous) return
    const updated = withStoreToggled(previous, store)
    if (updated === previous) return
    const next = tasksRef.current.map((task) => task.id === id ? updated : task)
    commitTasks(next)
    void persistPersonalMetadata(next)
  }

  function toggleComplete(id: string) {
    const stepId = stepIdOf(id)
    if (stepId) return toggleStep(stepId)
    const previous = tasksRef.current.find((task) => task.id === id)
    if (!previous) return
    const next = tasksRef.current.map((task) => {
      if (task.id !== id) return task
      if (task.recurrence) return withTick(task, currentDay)
      return { ...task, completed: !task.completed }
    })
    commitTasks(next)
    if (!previous.recurrence && !previous.completed) {
      releaseBlocks({ taskId: id })
      setProduct((current) => ({ ...current, activities: [...current.activities, {
        id: crypto.randomUUID(), domain: previous.domain, kind: 'task-completed', taskId: previous.id,
        projectId: previous.projectId, mode: previous.mode, occurredAt: new Date().toISOString(),
        estimateDeltaMin: previous.estimateMin,
      }] }))
    }
    const remote = remoteTasks()
    if (previous.recurrence) {
      void persistPersonalMetadata(next)
    } else if (keptInToDo()) {
      // The tick stands whether or not it could be sent; it goes up when it can.
      oweToDo((writes, at) => withChange(writes, previous, { completed: !previous.completed }, at))
    } else if (remote && previous.providerListId) {
      void remote.updateTask(previous, { completed: !previous.completed }).catch((error: unknown) => {
        commitTasks(tasksRef.current.map((task) => task.id === id ? previous : task))
        reportSync(error)
      })
    }
  }

  // An old link to the journal lands on notes in personal, and notes on the journal in work.
  const spaceView: View = view === 'journal' && activeDomain === 'personal' ? 'notes' : view === 'notes' && activeDomain === 'work' ? 'journal' : view === 'sessions' && activeDomain === 'personal' ? 'today' : view === 'memories' && activeDomain === 'work' ? 'today' : view
  const shownView: View = docked && spaceView === 'chat' ? 'today' : spaceView
  // The grocery list holds one of each thing (issue #33): copies already on it, or brought by another device or a note, are merged
  // into one, kept needed if any copy was (`duplicateItems`). Taking a copy off goes the way any delete does.
  useEffect(() => {
    if (activeDomain !== 'personal') return
    for (const { drop } of duplicateItems(visibleStoreItems(tasks, 'grocery'))) for (const item of drop) removeTask(item.id)
  }, [tasks, activeDomain])
  // Notes written, renamed, moved or deleted with no connection go up when the app opens and when the connection comes back.
  // The notes screen itself is fetched ahead, so it is there to open with no connection.
  const notesVault = activeDomain === 'personal' ? tripVault ?? (connectionStatus === 'connected' ? personalData?.notes : undefined) : undefined
  useEffect(() => {
    if (!notesVault) return
    const send = () => { if (waitingCount()) void syncNotes(offlineNotes(notesVault)) }
    send()
    const warm = setTimeout(() => { void import('./notes/NotesView').catch(() => {}) }, 5000)
    window.addEventListener('online', send)
    return () => {
      clearTimeout(warm)
      window.removeEventListener('online', send)
    }
  }, [notesVault])
  // What the tasks still owe To Do goes up when the connection comes back, as well as at every sync.
  useEffect(() => {
    if (activeDomain !== 'personal' || !personalData || connectionStatus !== 'connected') return
    const send = () => { void sendWrites(personalData) }
    window.addEventListener('online', send)
    return () => window.removeEventListener('online', send)
  }, [activeDomain, personalData, connectionStatus])
  const reviews = useReviews({ domain: activeDomain, currentDay, tasks, product, onProduct: setProduct, settings, notesVault: connectionStatus === 'connected' ? personalData?.notes : undefined, userName: account.name })
  const untriaged = tasks.filter((task) => task.domain === activeDomain && toSort(task))
  const activeProjects = product.projects.filter((project) => project.domain === activeDomain && project.status === 'active')
  const guesses = useTaskGuesses({ domain: activeDomain, tasks: untriaged, projects: activeProjects, settings })
  // The projects that could be worked on today: ones with steps left.
  const planProjects = activeProjects.filter((project) => openSteps(product, project.id).length > 0)
  const sessions = sessionsOn(product, currentDay, activeDomain)
  // A standing project that is done still opens, to be reopened or added to.
  const shownProject = projectOpen && (product.projects.find((project) => project.id === projectOpen.id && project.domain === activeDomain && isListedProject(project)) ??(projectOpen.planning && planProjects.length === 1 ? planProjects[0] : undefined))
  const canBlock = Boolean(blockCalendar())
  const openProject = (id: string) => setProjectOpen({ id })
  // A task he made on another device arrives sorted as soon as its guess comes, with no confirm step (issue #67).
  // The one open in the sort form is left to the form. Only the record changes, so To Do is owed nothing.
  useEffect(() => {
    const open = view === 'task' ? editingTaskId : undefined
    const taken = guessesTaken(tasksRef.current.filter((task) => task.domain === activeDomain && toSort(task)), guesses, currentDay, open)
    if (!taken.length) return
    const byId = new Map(taken.map((task) => [task.id, task]))
    const next = tasksRef.current.map((task) => byId.get(task.id) ?? task)
    commitTasks(next)
    void persistPersonalMetadata(next)
  }, [guesses, view, editingTaskId, activeDomain, currentDay])
  const floorToday = product.dayOverrides.some((item) => item.domain === activeDomain && item.date === currentDay && item.kind === 'floor')
  const strategicTodayMin = product.activities.filter((item) => item.domain === activeDomain && item.kind === 'strategic' && item.occurredAt.slice(0, 10) === currentDay).reduce((sum, item) => sum + (item.minutes ?? 0), 0)
  const primaryViews = primaryViewsFor(activeDomain)
  const railSlots = useRailSlots()
  const contentRef = useRef<HTMLDivElement>(null)
  useFitColumns(contentRef, `${activeDomain} ${shownView}`)
  // Each screen keeps its place: a new one starts at the top, back finds the list where it was, and a task page always opens at its top (issue #40).
  useScreenPlace(`${activeDomain} ${shownView}${shownView === 'task' ? ` ${editingTaskId ?? 'new'}` : ''}`, shownView === 'task')
  const moreViews = moreViewsFor(activeDomain)
  // Every entry under … carries an icon, the same one a screen wears on the rail (issue #37).
  const menuFor = (shown: typeof moreViews): MenuItem[] => [
    ...(updateReady ? [{ label: updateByHand ? 'update ready · install' : 'update ready · restart', icon: 'refresh' as const, onSelect: () => void checkForUpdate() }] : []),
    ...shown.map((item) => ({ label: item.view, icon: item.icon, onSelect: () => setView(item.view) })),
    ...(install.canPrompt ? [{ label: 'install app', icon: 'download' as const, onSelect: () => void install.install() }] : []),
  ]
  const moreItems = menuFor(moreViews)
  const railPrimary = primaryViews.filter((item) => !(docked && item.view === 'chat'))
  const rail = splitRail(moreViews, railSlots, railPrimary.length, menuFor([]).length)
  const railMenu = menuFor(rail.underMore)
  const chat = <Suspense fallback={null}><ChatView key={activeDomain} domain={activeDomain} owner={account.owner} settings={settings} actions={companionActions} summary={companionActions.todaySummary()} hasCalendar={activeDomain === 'personal' && connectionStatus === 'connected'} onSettings={() => setView('settings')} onChangeSettings={(change) => changeSettings((current) => ({ ...current, ...change }))} notesVault={connectionStatus === 'connected' ? personalData?.notes : undefined} userName={account.name} prefill={touring ? undefined : kickoff} onPrefilled={onKickoffUsed} attach={chatAttachment} onAttached={() => setChatAttachment(undefined)} docked={docked} talk={talk} onTalkStarted={() => setTalk(false)} mail={activeDomain === 'personal' && connectionStatus === 'connected' ? personalData?.mail : undefined} mailId={activeDomain === 'personal' ? mailId : undefined} mailOff={connectionStatus !== 'connected' && (connectionStatus === 'unconfigured' || Boolean(personalData) || Boolean(syncError))} onMailTaken={() => setMailId(undefined)} onMemory={(name) => { setMemoryStart(name); setView('memories') }} /></Suspense>

  function navButton(item: { view: View; icon: IconName }) {
    return <button key={item.view} data-tour={item.view} className={shownView === item.view ? 'active' : ''} onClick={() => setView(item.view)} type="button" aria-current={shownView === item.view ? 'page' : undefined}><Icon name={item.icon} /><span>{item.view}</span>{settingsDot && item.view === 'settings' && <i className="nav-dot" aria-hidden="true" />}</button>
  }

  return <div className={`app${docked ? ' is-docked' : ''}`}>
    <nav className="rail" aria-label="primary">
      {railPrimary.map(navButton)}
      {rail.onRail.map(navButton)}
      {railMenu.length > 0 && <div className="rail-more"><Menu label="more" align="start" items={railMenu}><Icon name="more" /><span>more</span>{settingsDot && <i className="nav-dot" aria-hidden="true" />}</Menu></div>}
    </nav>

    <div className="main">
      <header className="topbar">
        {showsWork(account) ? <div className="switch" role="group" aria-label="space">
          {(['personal', 'work'] as const).map((item) => <button aria-pressed={activeDomain === item} className={activeDomain === item ? 'selected' : ''} key={item} onClick={() => onDomain(item)} type="button">{item}</button>)}
        </div> : <span />}
        {shownView !== 'task' && <button className="icon-button" data-tour="new" type="button" aria-label="new task" title="new task" onClick={startAddingTask}><Icon name="plus" /></button>}
      </header>

      <div className={`content view-${shownView}${deckViews.includes(shownView) ? ' is-deck' : ''}`} ref={contentRef}>
        {install.installed && shownView === 'today' && <div className="install-banner"><span>installed. open my brain from your apps</span></div>}
        {install.offer && !install.installed && shownView === 'today' && <div className="install-banner">
          {install.offer === 'prompt'
            ? <><span>install my brain</span><button className="primary" type="button" onClick={() => void install.install()}>install</button></>
            : install.offer === 'chrome'
              ? <><span>install my brain</span><button className="primary" type="button" onClick={openInChrome}>open in chrome</button></>
              : <span>share → add to home screen</span>}
          <button className="icon-button" type="button" aria-label="dismiss" onClick={install.dismiss}>×</button>
        </div>}
        {sharing && <Suspense fallback={null}><ShareLanding onClose={() => setSharing(false)} /></Suspense>}
        {shownView === 'today' && <TodayView domain={activeDomain} currentDay={currentDay} place={currentPlace} here={activeDomain === 'personal' ? here : undefined} placeOverride={placeOverride} onPlaceOverride={setPlaceOverride} gone={gone} onGone={setBackOn}
          commitments={commitments} weeklyCommitments={weeklyCommitments}
          plan={plan} pickedMin={pickedMin} energy={energy} onMinutes={(min) => setPick(min ? { min, at: Date.now() } : undefined)} onEnergy={setEnergy}
          weekPaid={weekPaid} floorToday={floorToday} strategicTodayMin={strategicTodayMin}
          onFloorNight={() => setProduct((current) => ({ ...current, dayOverrides: [...current.dayOverrides, { date: currentDay, domain: activeDomain, kind: 'floor' }] }))}
          onStrategic={(minutes) => setProduct((current) => ({ ...current, activities: [...current.activities, { id: newId('activity'), domain: activeDomain, kind: 'strategic', occurredAt: new Date().toISOString(), minutes }] }))}
          untriaged={untriaged} guesses={guesses} projects={activeProjects} onTasks={() => setView('tasks')} openCount={openTasks.length} openMin={openEstimate} onToggle={toggleComplete} onOpen={editTask} onRetriage={() => setRetriaging(true)} doneTasks={doneToday(tasks, product.activities, currentDay, activeDomain, stepsDoneOn(product, currentDay, activeDomain))}
          sessions={sessions}
          goalsDue={activeDomain === 'personal' && !gone ? goalsInLastWeek(product, currentDay, currentPlace) : []}
          projectChoices={planProjects.filter((project) => projectOfferedHere(project, product.goals, currentPlace)).map((project) => ({ project, steps: openSteps(product, project.id).filter((step) => step.planDate !== currentDay) })).filter((choice) => choice.steps.length > 0)}
          onAddSteps={(projectId, stepIds) => setProduct((current) => withSession(current, projectId, [...stepIds, ...openSteps(current, projectId).filter((step) => step.planDate === currentDay).map((step) => step.id)], currentDay))} onProject={openProject} onProjectOff={(id) => setProduct((current) => withoutSession(current, id, currentDay))}
          calendar={eventsOn(calendarEvents, currentDay)} inbox={activeDomain === 'personal' ? inboxCounts : undefined} mailAppUrl={activeDomain === 'personal' ? besideThisApp(settings.mailAppUrl) : ''} />}
        {shownView === 'tasks' && <TasksView domain={activeDomain} tasks={tasks} currentDay={currentDay} projects={activeProjects} onToggle={toggleComplete} onOpen={editTask} />}
        {shownView === 'dashboard' && <WorkScreens currentDay={currentDay} />}
        {shownView === 'sessions' && <SessionsView />}
        {shownView === 'progress' && <ProgressView domain={activeDomain} product={product} tasks={tasks} journalVault={activeDomain === 'personal' ? tripVault ?? (connectionStatus === 'connected' ? personalData?.notes : undefined) : undefined} currentDay={currentDay} heldEvents={heldEvents} onOpenNote={(path) => { setNoteStart({ path }); setView('notes') }} onNewEntry={(slice) => { setNoteStart({ journal: slice }); setView('notes') }} onProduct={setProduct} onGoals={() => setView('goals')} onReview={reviews.open} readMoney={activeDomain === 'personal' ? moneyReader(settings) : undefined} findsModel={activeDomain === 'personal' && settings.aiMode !== 'off' ? () => guessModel('personal', settings) : undefined} onStoreItems={insertStoreItems} onProject={openProject} />}
        {shownView === 'chat' && chat}
        {shownView === 'goals' && <GoalsView domain={activeDomain} product={product} tasks={tasks} currentDay={currentDay} heldEvents={heldEvents} canHold={activeDomain === 'personal' && connectionStatus === 'connected'} holdError={syncError} onProduct={setProduct} onEditGoal={(id, changes) => { updateGoal(id, changes) }} onHold={(id) => holdAction(() => holdGoal(id))} onRelease={(id) => holdAction(() => releaseGoal(id))} onProject={openProject} onProjectDone={finishProject} onProjectReopen={reopenProject}
          planModel={activeDomain === 'personal' && settings.aiMode !== 'off' ? () => guessModel('personal', settings) : undefined} calendar={activeDomain === 'personal' ? ahead?.events ?? calendarEvents : []} />}
        {shownView === 'stores' && <StoresView activeStore={activeStore} tasks={tasks} order={settings.storeOrder} onStore={setActiveStore} onToggle={toggleComplete} onOrderState={setOrderState} onStoreToggle={toggleItemStore} onAdd={addTask} onDelete={(id) => { removeTask(id) }}
          onOrder={(store, names) => changeSettings((current) => ({ ...current, storeOrder: withStoreOrder(current.storeOrder, store, names) }))} />}
        {(shownView === 'notes' || shownView === 'journal') && <Suspense fallback={<header className="view-head"><h1>{shownView}</h1></header>}><NotesView key={activeDomain} domain={activeDomain} settings={settings} vault={activeDomain === 'personal' ? tripVault ?? (connectionStatus === 'connected' ? personalData?.notes : undefined) : workJournal} projects={activeDomain === 'work' ? activeProjects : undefined} onSettings={() => setView('settings')} onChat={(attachment) => { setChatAttachment(attachment); setView('chat') }} start={noteStart} onStarted={noteStarted} /></Suspense>}
        {shownView === 'trips' && <TripsView vault={tripVault} currentDay={currentDay} onSettings={() => setView('settings')} />}
        {shownView === 'memories' && <MemoriesView vault={notesVault} folder={memoryFolders.personal} start={memoryStart} onStarted={() => setMemoryStart(undefined)} onSettings={() => setView('settings')} />}
        {shownView === 'settings' && <SettingsView domain={activeDomain} accountName={accountName} connectionStatus={connectionStatus} settings={settings} syncing={syncing} syncedAt={syncedAt[activeDomain]} syncError={syncError} canInstall={install.canPrompt} onInstall={() => void install.install()} onConnect={connectPersonal} onDisconnect={disconnectPersonal} onSync={() => { void (activeDomain === 'work' ? syncWork() : syncPersonal(personalData, true)) }} onSettings={changeSettings} account={account} onAccount={markAccountChanged} />}
        {shownView === 'task' && mailTaskOpen && !editingTaskId && <>
          <header className="view-head"><button className="icon-button" type="button" aria-label="back" onClick={() => setView(taskFrom.current)}><Icon name="back" /></button><h1>new task</h1></header>
          <Empty>opening email</Empty>
        </>}
        {shownView === 'task' && !(mailTaskOpen && !editingTaskId) && <TaskPage savedPlaces={known} key={editingTaskId ?? (mailTask ? `mail ${mailTask.id}` : 'new')} domain={activeDomain} existingTask={tasks.find((task) => task.id === editingTaskId)} guess={editingTaskId ? guesses[editingTaskId] : undefined} draft={editingTaskId ? undefined : mailTask?.draft} problem={editingTaskId ? undefined : mailTask?.problem} mailAppUrl={activeDomain === 'personal' ? besideThisApp(settings.mailAppUrl) : ''} projects={activeProjects} onAdd={addTask} onUpdate={updateTask} onDelete={deleteTask} onDone={finishTask} onNotMine={delegateTask} onChat={(attachment) => { setChatAttachment(attachment); if (!docked) setView('chat') }} onCancel={() => { setEditingTaskId(undefined); setView(taskFrom.current) }} blocks={editingTaskId ? blocksFor(product.timeBlocks, { taskId: editingTaskId }) : []} onBlock={canBlock ? blockTime : undefined} onUnblock={(id) => holdAction(() => unblockTime(id))} store={activeStore} onBuy={(item) => { insertTask(item); if (item.storeType) setActiveStore(item.storeType) }} storeItems={tasks} onNeedAgain={toggleComplete} onNote={(name) => { setNoteStart({ name }); setView('notes') }} onJournal={() => { setNoteStart('journal'); setView('notes') }} />}
      </div>

      {quickAddOn(shownView) && <QuickAdd key={`${activeDomain}-${shownView}-${currentDay}`} className="is-pinned" domain={activeDomain} currentDay={currentDay} projects={activeProjects}
        defaults={quickDefaults({ from: 'tasks', day: currentDay })} onAdd={insertTask} />}

      {shownView !== 'task' && <nav className="tabbar" aria-label="primary">
        {primaryViews.map(navButton)}
        <Menu label="more" items={moreItems}><Icon name="more" /><span>more</span>{settingsDot && <i className="nav-dot" aria-hidden="true" />}</Menu>
      </nav>}
    </div>

    {docked && <aside className="dock">{chat}</aside>}
    {projectOpen && shownProject && <ProjectSheet key={shownProject.id} project={shownProject} product={product} tasks={tasks} today={currentDay} planning={projectOpen.planning} canBlock={canBlock} onProduct={setProduct} onTask={toggleComplete} onOpenTask={editTask} onAddTask={insertTask} onBlock={blockTime} onUnblock={(id) => holdAction(() => unblockTime(id))} onDone={() => finishProject(shownProject.id)} onReopen={() => reopenProject(shownProject.id)} onProject={openProject} onClose={() => setProjectOpen(undefined)} />}
    {projectOpen && !shownProject && projectOpen.planning && planProjects.length > 0 && <ProjectPicker projects={planProjects} product={product} onPick={(id) => setProjectOpen({ id, planning: true })} onClose={() => setProjectOpen(undefined)} />}
    {retriaging && toRetriage.length > 0 && shownView === 'today' && <RetriageSheet key={activeDomain} tasks={toRetriage} currentDay={currentDay} onUpdate={updateTasks}
      onChat={(attachment) => { setChatAttachment(attachment); setRetriaging(false); if (!docked) setView('chat') }} onClose={() => setRetriaging(false)} />}
    {reviews.overlay}
    {touring && <Tour view={view} aiOn={settings.aiMode !== 'off'} onView={setView} />}
    <UpdateToast />
  </div>
}
