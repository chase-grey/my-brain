# project guidance

## ui copy and voice

- Keep interface copy short, direct, and natural. It should sound like the product owner, not like generated marketing or explanatory prose.
- Do not add subtitles, eyebrow text, helper copy, empty-state commentary, or other explanatory text unless it communicates something the user actually needs in that moment.
- Remove filler such as “Do these when their moment fits. They won’t block other suggestions.” Do not explain behavior that is already obvious from the interface.
- Use lowercase text for all interface-authored titles, subtitles, headings, navigation labels, button labels, form labels, options, placeholders, and similar controls.
- Preserve the original casing of user-entered content, proper nouns, acronyms, and data from external systems.
- Prefer familiar, plain labels over clever, polished, motivational, or conversational copy.
- When new copy is necessary and the wording is not obvious, ask the product owner what they would say or offer a few short lowercase options for them to choose from. Use their answer as the voice reference for similar copy.
- Do not block straightforward implementation on a copy interview when an established label or existing product-owner phrasing already provides a clear answer.

## color

The only colors are the theme tokens at the top of `src/styles.css`: the neutrals and the one accent. No red, yellow, amber or green for errors, warnings, delete, behind or success, and no new color tokens. Where something needs emphasis, use the accent, the text color or weight. The life wheel's eight area hues (`wheelHue`) name the areas and are the one exception. `src/styles.test.ts` fails on any other color.

The accent is worn, not saved for emphasis alone (Chase, 2026-11-25: use it more, the way workout-tracker does): on the screen you are on in the tab bar and rail, the chosen space and the chosen option of any picker, the new task button, the ring of an open task, what I said in the chat, the chat's one button, secondary buttons, and anything that reads as loud, earned or needing me. Tints are mixed from `--accent` in place, never a new token. A new control of one of these kinds wears it the same way; titles, body text and card grounds stay neutral.

The accent itself can be changed: settings has a swatch for the app's color and one for a color of my own, mixed on three sliders or typed as hex, kept on the device (`src/accent.ts`, `AccentPicker`; the pattern is `~/.claude/patterns/custom-accent.md`). Style against `--accent` and `--on-accent` only, never the default's hex, so everything follows it. The picker's own swatches and slider tracks are written in the component, the one place a color sits outside the tokens.

The app draws its own dark ground, so the page carries `<meta name="darkreader-lock">` (Chase, 2026-12-09, after Dark Reader in Chrome on the work pc flattened every card and the accent into one colour). Do not take it out; my-mail carries the same line. `shell.test.ts` holds it.

## nothing left to do

Chase, 2026-11-25. A list that is empty because everything on it was dealt with is celebrated, not reported: the accent dot with the check cut out (`Done` in `src/ui.tsx`), no words, as my-mail's empty inbox. Today and this week on today wear it when nothing is due. The pattern is `~/.claude/patterns/empty-states.md`. An empty list that owes nothing either way (no notes yet, nothing found, loading) keeps its plain words (`Empty`). `done.test.tsx` holds this.

## repeating tasks

Chase, 2026-12-10: the vitamins are tasks, and anyone can make a task that repeats, with a streak, freezes and a view of how consistent they are. `routine.test.ts`, `TaskPage.test.tsx` and `allTasks.test.ts` hold these; the rules are in `src/domain/routine.ts`. There is no personal care card and no habit apart from a task; do not bring one back.

- A task repeats when `repeats` on its form is set: every day, every other day, every 3 days, every week, or certain days of the week. It is on today the days it is due, is ticked like any task, and lists under routines on `tasks`. It has no due date, hide until, reminder or store, and takes a time of day (`when`).
- A repeating task is kept by the app, never by To Do. A new task can be made repeating and a repeating one changed; a task To Do holds cannot be turned into one, and a repeating one cannot be turned back.
- A personal repeating task with a place is on today only there: away from it the row is not drawn, not shown with a hint (`routineHere`). The multivitamin and iron start at home. Work tasks are all at work and stay.
- The streak is due days done in a row (`streakOf`). Today not yet done ends nothing. A freeze is earned for each seven in a row, two are held at most, and a missed day spends one by itself; with none held the streak ends. Nothing is asked.
- Every day it was done is kept 400 days (`doneDays`), and the streak is counted from those days each time, never stored. Changing how often starts the new rule today and carries the streak and freezes into it (`withRule`).
- Opening one shows its streak, the freezes held, the last five weeks a day at a time and how many of the last four weeks' due days were kept (`RoutineCard`). Its row says the streak once it is two or more, in place of the length.
- It rides to every device: one record a task in the account's log (`routine`), deleted ones too, and the record made last stands (`mergeRoutines`). Anything new he can set on one goes in that record.
- Reviews are told each one's days kept out of days due, and its streak.
- The chat makes one when he asks for something to do again and again (`repeat`, `repeat_days`, `when` and `where` on `create_task`): the same choices the form has and nothing else, made the way the form makes it (`companionTask`). It is a light action, as any task the chat adds. The chat is told how often each repeats and the streak and freezes it stands at. `companionTools.test.ts` holds this.

## done today

Chase, 2026-11-25. `doneToday.test.ts` and `motion.test.tsx` hold these.

- Today ends with a `done today` card: what was ticked off today in this space, tasks, store items and routines, newest first (`doneToday` in `src/domain/doneToday.ts`). It is not drawn until something is done, and "today" is the day on this device's clock, not the utc day.
- A task ticked off leaves the list it was on and turns up there. The today card keeps its count, and wears the check when everything due is done.
- Each row's check takes the task back.

## motion

Chase, 2026-11-25. `motion.test.tsx` holds these; the styles are the last block of `src/styles.css`.

- A ticked task is seen done before it leaves: the check pops with a ring and sparks, the title strikes, and the row folds away (`TaskRow` in `src/ui.tsx`, `leaveMs`). The tick is saved when the row has gone, or at once if the screen is left first; a second tap while it is leaving takes it back. A new list of tasks uses `TaskRow` and gets this.
- A check pops only when it was just ticked there, never for one already done when the list was drawn.
- What arrives (a screen's pieces, a card, a row) only fades and moves up or down. Never sideways, never a whole card scaled: the card screens are measured while it plays, and nothing stops animations to measure, since that starts every one of them again.
- An animation on a card ends with `backwards`, never `both` or `forwards`: a card that keeps the last frame becomes its own layer and its menu opens under the next card.
- Every animation sits inside `prefers-reduced-motion: no-preference`, and with motion turned down a tick is saved at once.
- Motion wears the accent like everything else; no new colors.

## welcome and the tour

Chase, 2026-11-25. `tour.test.ts` and `WelcomeView.test.tsx` hold these; the rules are in `src/tour.ts` and it is workout-tracker's tour (`src/lib/tour.ts` there).

- The welcome asks a new person what the app is for (`uses`), between their name and ai. Nothing has to be picked.
- Picking email offers my mail and picking workouts offers workout tracker, on a step of their own that is not drawn otherwise (`appOffers`). The links go through `besideThisApp`. Picking email also points today's email card at my mail.
- The picks choose the tour's steps; someone who picked nothing is shown every step. The picks do not hide a screen.
- The tour follows the welcome's questions only. One of your own devices takes its settings from the account and is never shown it. `show me around` in settings starts it again. It is personal only.
- A step says why the thing matters, never how to press it. This is the one place the app explains itself; the rule against helper copy stands everywhere else.
- A step lights a screen's button or the new task button, never a card: cards come and go. A screen kept under … lights the ….
- What setup typed for the chat waits until the tour is over, and the tour ends on the screen it came up over.
- A new screen worth a sentence gets a step in `tourSteps`, with `needs` when it belongs to one pick.

## updates

A new deploy reaches an open tab or installed window on its own (`src/appUpdate.ts`, the pattern in `~/.claude/patterns/app-update.md`; my-mail carries the same file). The app reloads onto it at a quiet moment: off screen, just reopened and not yet touched, or left alone for five minutes. It never reloads over an open sheet, a draft, or a screen that called `holdUpdates`. Until the reload happens, the more menu wears a dot and offers `update ready · restart`, and the settings button says the same. A new screen whose state a reload would lose calls `holdUpdates()`. Do not reload any other way.

The installed android app follows the same rules (Chase, 2026-11-25: no reinstalling for each change). Every push publishes the web part beside the apk, and the app downloads it and moves onto it at a quiet moment (`src/native/update.ts`, `UpdatePlugin.java`). Only a change to the native part (anything under `android/`, the shell's config, a capacitor package) needs the apk; then the button reads `update ready · install`, downloads it and opens android's installer, and nothing installs or reloads on its own. Keep native changes rare and together, since each one costs Chase an install. `update.test.ts` holds the choice between the two.

A move onto an update lands on the newest build, never the one that was found (Chase, 2026-11-25: several updates came one restart at a time). The shell moves onto the build it has downloaded, so the app keeps asking after it has found one, and both the button and the quiet reload ask once more before moving (`appUpdate.flow.test.ts`). On the web the reload fetches the page fresh, so it lands on the newest by itself.

## status bar

Chase, 2026-11-25. The android shell draws the app under the phone's status bar and tells the page how tall it is. `--top-inset` in `src/styles.css` holds that height, and anything at the top edge (the top bar, a full-screen layer, the rail, a height worked out from the screen) pads itself by it. Never use `env(safe-area-inset-top)` directly: older phones report it wrong, and the shell's own number comes first. `shell.test.ts` holds this.

## monitors

Chase, 2026-11-25, after two asks. `src/fitColumns.ts` lays out every screen made of cards (today, progress, goals, settings, trips, the work dashboard) from the size of the window in both directions, and `fitColumns.test.ts` holds the rules.

- A window with height to spare stacks the cards into fewer columns and draws them larger, up to 1.35 times, rather than leaving a row of small cards over an empty window.
- Columns are added, and the cards shrunk back, only when the cards would otherwise run past the bottom of the window.
- Cards never go under 22rem wide, and the block of cards sits centred.
- A new screen made of cards joins `deckViews` in `App.tsx`. Do not give one a fixed column count or a width cap of its own.
- The side rail shows the screens from the … menu as buttons of its own while it has the height (`src/rail.ts`, `rail.test.ts`). Only what does not fit stays under …, and with nothing left under it the … is not drawn. A new screen is added to `moreViewsFor` with an icon, never to the rail or the menu alone.
- The phone is untouched: none of this applies under 48rem.

## localhost on the work pc

Chase, 2026-11-25. Epic's network blocks `chase-grey.github.io`, so on the work pc my-brain, my-mail and workout-tracker are served from `http://localhost:5270/` by `npm run local` (`scripts/local-apps.mjs`), side by side under the paths github pages gives them.

- It serves what is deployed: each app is built from `origin/main` in `<repo>/.worktrees/local`, checked every five minutes. It never serves a working tree. Never `rm -rf` that worktree, its `node_modules` is a junction to the real one.
- Microsoft knows a localhost copy only by its root (`http://localhost/`, any port), so sign-in returns to the root page, which hands the result back (`signInReturnUrl` in `src/site.ts`). Do not build a redirect address any other way.
- A sign-in is kept when the browser closes, on every device (Chase, 2026-11-25): `keepSignIn` gives msal's key cookie a 90 day life, renewed on each open. Without it every browser restart comes back signed out.
- The work pc opens in the work space, every time it opens or reloads (Chase, 2026-12-10, after asking twice): `openingSpace` in `src/site.ts`. A browser cannot read the network, so the work pc is known by its copy, plain http on localhost (`onWorkPc`); the android shell is https://localhost and is not it. Every other device opens in personal, and a message handed over from my-mail opens in personal on the work pc too.
- The published copy on the work pc hands itself to the local one (Chase, 2026-12-10: "can we just hardcode in that that one should be work always"). A browser cannot tell which pc it is on and the bridge will not answer the published site, so that browser is marked once, by opening the published copy with `#workpc` (`#notworkpc` takes it off); from then on it goes straight to `localhost:5270` on the same screen (`workPcCopy` in `src/site.ts`, before the app starts in `main.tsx`). `npm run local` is one of the play button's commands, so the copy it lands on is running. When a copy cannot do what he asked, send him to the one that can; do not report it as a limit.
- At work the phone is in the work space as well (Chase, 2026-12-10, the third ask: "when at work, the app should default to the work toggle (obviously!)"). The space goes by the place `auto` shows on today, from the same readings, so the two never disagree (Chase, 2026-12-11, the fourth ask: it said `at work · auto` and was still in personal): whenever that place becomes work the space moves to work, and when it stops being work, to personal (`spaceFollower` in `src/domain/whereabouts.ts`). That is the wifi first and the clock when the wifi says nothing, looked at when the app opens, comes back to the front and each minute it is open. While he stays where he is, a space picked by hand stands. Nothing moves over a draft or an open sheet; the move waits and is made at the next reading. The device log says each place and each move. Never read where he is a second way for the space. Anything new that knows he is at work starts in work; do not rule a signal out of moving the space without asking. `whereabouts.test.ts` holds this.
- A link from one app to another goes through `besideThisApp`, so a local copy opens the local sibling. A new link to a sibling app does the same.
- The bridge allows that origin (`$AllowedOrigins` in `work/bridge/work-bridge.ps1`).
- `site.test.ts` holds these; my-mail carries the same file.

## signing in to microsoft

Chase, 2026-11-25. `signInReturn.test.ts` holds these.

- Connecting leaves him on the screen he connected from. In a browser the sign-in is a popup and the page never moves. In the android shell the whole page goes to microsoft, so the screen is remembered before it leaves (`rememberPlace`) and put back before the app starts (`takeSignInResponse`). A new redirect to microsoft calls `rememberPlace` first.
- Microsoft's answer is taken out of the address before the app starts and handed to msal from memory. Never leave it for msal to read from the address: the app writes its own hash there first.
- A popup or a hidden renewal frame hands its answer to the window that asked, in the shell too (`signInArrival`). Only the shell's own top page keeps it.
- A renewal that times out quietly is finished in a sign-in window when he asked for it by hand (`needsWindow`): on a localhost copy Edge stops the hidden renewal frame from coming back to localhost, so `sync now` there opens the window (found from the test profile, 2026-12-03).
- A sign-in window may stay open ten minutes (`signInWindowMs`; my-mail sets the same). msal's default minute ends while a password and a code are still being typed, and shows as `timed_out`.
- msal empties the address once it has read an answer, even one handed to it from memory, and the app follows an emptied address to today. The screen that was put back is held from before the app starts until the answer has been read (`holdPlace`, `placeHeld`).
- The android shell brings the page back to the app when it is away at another site, or when microsoft's answer arrives at the address it is already on (`ReturnPlugin.java`). Microsoft answers without showing a page when it already knows who is signing in, so the webview never leaves; that answer is loaded with `?back=` added so it starts the app anew, and `main.tsx` takes it off. Loading the same address with only the part after # changed starts nothing, which is what left `connecting` up until msal timed out (found from the sign-in log, 2026-11-25). The app moving within itself with no answer, as a reload onto an update does, is left to the webview.
- The phone app cannot be inspected from a computer, so a sign-in writes down what it did (`src/signInLog.ts`, and the shell's side in `ReturnPlugin.java`): steps, msal's error codes with the reason under them, and addresses without anything after ? or #. Never a token, a code or an email. `sign-in log` shows it beside a failed or missing connection, to read or copy. A new step in signing in adds its line. `signInLog.test.ts` holds what it may keep.
- `.scratch/pw/redirect-signin.mjs` and `redirect-place.mjs` run the shell's whole-page sign-in in desktop Edge against the real account. They cover the app's side, not the webview's.

## device log

Chase, 2026-12-02, after voice failed on the phone and nothing here could say why. `deviceLog.test.ts` holds these; the rules are in `src/deviceLog.ts`.

- The app writes down what it did where a failure would otherwise leave no trace (`noteDevice`): the steps of a spoken conversation, the recognizer's own error, a reply that failed, an error nothing caught, the app opening. A problem is marked with `!`.
- A line holds steps, counts and codes. Never what was said, typed or read, a title, a token or an email; a length stands in for words, and anything an error quotes is cut out. Work lines carry a kind only.
- The lines go to the account's app folder, `logs/<device>.txt`, one file a device, written over: when the app opens or is put away with new lines, and a few seconds after a problem. Nothing is sent when nothing was added, and a failed send waits.
- Lines leave on their own: the newest 300, none older than 14 days.
- `device log` in settings shows the same lines with the sign-in log among them, newest first, to read or copy. The sign-in log keeps its own button beside a failed connection.
- `.scratch/pw/device-log.mjs` reads every device's file from the pc. Asked why something failed on the phone, read it before anything else.
- A new feature that runs on the phone and can fail out of sight (a native plugin, a background send, anything with the mic) writes its steps and its errors here.

## the play button

Chase, 2026-12-10. A folder has one play button in Session Runner, and it runs everything the folder needs. my-brain's runs the dev server on 5174, the bridge, the local copies on 5270 (`npm run local`) and the fixer, and is marked `autoStart`, so all four come up when Session Runner opens. It is the one task under my-brain in Session Runner's `launcher-settings.json` (in its data folder under `AppData/Roaming`). Something new that should run alongside joins that task's commands. Never add a second task.

## restarting the bridge

`npm run bridge` runs `work/bridge/work-bridge.ps1` (the work side is a separate private repo checked out at `work/`), a PowerShell HttpListener on port 47321. To restart it after an edit, stop only that process, by PID:

```powershell
# HttpListener binds through http.sys, so Get-NetTCPConnection reports PID 4 (System) for the port; find the bridge by its command line instead.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*work-bridge.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','work/bridge/work-bridge.ps1' -PassThru | Select-Object -ExpandProperty Id
```

Never kill powershell.exe by image name (`taskkill /IM`, `Stop-Process -Name`): every Session Runner terminal on this machine is a powershell.exe hosting a Claude session, and one such line killed all of them, twice, on 2026-11-05. A global hook now denies kills by image name; kill by PID.

## chat voice and context

Chase, 2026-11-25. `speech.test.ts`, `stopPhrase.test.ts`, `context.test.ts` and `ChatView.test.tsx` hold these.

- A spoken message is never cut off at a breath. The recognizer's stretches are chained (`dictate` in `src/voice/speech.ts`) and the message ends only after two seconds without a new word.
- Spoken words land in the message box as they are heard, and stay there when listening ends for any reason other than sending.
- The phone's own recognizer gives no words until a stretch is over, so it says when talking starts (`speech`) and neither clock runs while someone is mid-sentence: a long sentence is not taken for quiet, and a message is not sent while its next sentence is being said. A recognizer added later that holds its words back does the same.
- The waveform button starts a conversation: a pause sends, the reply is read aloud, and it listens again. It ends on a tap, on the words "stop listening", or when the app is hidden, and never on quiet alone. A typed message with voice off is never read aloud.
- There is one button beside the message box (`composerButton` in `ChatView.tsx`): the waveform, which becomes send once there is typed text or an attached file and voice is off. Model, effort, new chat, past chats and upload live in the … menu at the top right of the chat, not around the message box.
- There is no context switch. Each message either carries on the thread or starts a new one (`src/companion/context.ts`): Jev decides when there is a key, the clock (15 minutes) when there is not, and a thread reopened from the history is always carried on. What is on screen after a send is what the model was given.
- What goes along with a message is capped in code (`contextTurns`), newest first. The model is never asked to manage its own context.
- Work chat is never sent to Jev; its thread goes by the clock.
- Work is typed only (Chase, 2026-11-25): the recognizers send audio to Microsoft or Google, so the work chat and the work journal have no mic and read nothing aloud (`voiceAllowed` in `src/voice/speech.ts`). Do not add a speech path for work that leaves the device.
- A thread opened about an email (handed over from my-mail) always carries on, until a new chat is started.

## when something is out of reach

Chase, 2026-12-10: when something the app leans on goes down, the loss should be small. Each of these has a second way, and what he said, typed or made is kept until it can go where it was going. A new thing that leans on a service gets the same: say what is lost when the service is away, and keep that.

- Hearing has three rungs on the phone (`src/voice/nativeSpeech.ts`, `src/voice/recordings.ts`, `VoicePlugin.java`). The phone's usual recognizer first. When it cannot be reached, the recognizer that runs on the phone itself, for that stretch and the next two minutes of them. When nothing can hear, the microphone is recorded until the next tap or until the app is hidden: the chat's box reads `recording`, a note says `recording`.
- A recording is written down by the phone, never by a new service (Chase, 2026-12-10: "do phone itself"): the recognizer on the phone itself first, then the phone's usual one. It is tried as soon as it is kept, when the place it was made in opens, when the connection comes back and when the app comes back to the front. The sound stays in the app's own folder and is deleted once it has been written down.
- Its words land where they were being said, as a draft (Chase, 2026-12-10): in the chat's message box after whatever is there, never sent on their own, or in the note, at the cursor while it is being written in and at its end otherwise. Words with nowhere to land yet leave the recording waiting.
- A recording nothing has written down shows as `recording · 0:42` over the message box or the note, plays on a tap and can be deleted. One left alone leaves after 14 days.
- None of this is in a browser, which cannot hand a recording to a recognizer, or in work, which stays typed. An installed app from before the plugin ends the old way, with the words it had.
- A personal task made, ticked, renamed, moved to another day or deleted is written down first and sent to To Do after (`src/data/taskWrites.ts`). What is waiting goes up at every sync and when the connection comes back, and until it has, a sync reads To Do as it will be once it has: a task To Do has not been given stays, and a tick is never taken back. A change To Do refuses five times, or one to a task that is gone there, is dropped and written in the device log; a task To Do has not been given is never dropped. Anything new that writes a personal task to To Do goes through `oweToDo` in `App.tsx`, never straight to the provider.
- A chat message that failed before anything was done for it can be sent again as it was (`resendable` in `companionStore.ts`): `send again` under the failure, and by itself when the connection comes back or the app comes back to the front within ten minutes. A failure that came after a task was made or a note written is never sent again on its own, since that would do it twice.
- The model has two ways on a device that has reached a bridge (`KeyFirstClient` and `BridgeModelClient` in `src/companion/bridgeModel.ts`): the bridge falls back to the personal key when it is gone or Claude Code on it fails, and the key falls back to the bridge when its service cannot answer (no connection, a refused or empty key, too many requests, the service down), staying there two minutes before the key is tried again. A request the service refused for what was in it is not moved, and a photo or pdf stays with the key. The work rules stand: work words never go to the key.
- `taskWrites.test.ts`, `recordings.test.ts`, `bridgeModel.test.ts` and `companion.test.ts` hold these, and `.scratch/pw/resilience-shot.mjs` runs the chat's side in headless Chrome at phone size. The phone's recognizers and recorder cannot be run from the pc: a change to `VoicePlugin.java` is checked on the phone, with the device log read after.

## work chat on the phone

Chase, 2026-12-08. The whole of it is in `docs/phone-chat.md`.

- Away from the work pc the work chat goes by work OneDrive, the road he chose: each message is a file in the app's own folder there (`relay/in`), the bridge answers it with the same Claude Code as the chat at the desk, and the answer comes back beside it (`relay/out`). Work words still go nowhere else: never the personal key, Jev or the personal account, and never a model on the phone.
- Nothing waits on the answer. A message shows `waiting for the work pc`, more can be typed behind it, and each answer lands under the message it answers. One with no answer after a week stops waiting and says so.
- A message that opens with `journal` is a brain dump: it goes to that day's work journal under its time and is not sent to claude, as a Transcribe recording titled `journal` does.
- A phone thread is a Claude Code session on the pc. `past chats` at the desk lists the phone's threads and carries one on.
- The work sign-in is the Transcribe app's (Chase, 2026-12-08: "just use how mark's app works"): a code typed at microsoft, on the registration the company already approved, asked for `Files.ReadWrite` and nothing else (`src/data/workMicrosoftAuth.ts`). That reaches every file on work OneDrive, so the code does the narrowing: `WorkRelayFiles` is the only thing that uses the sign-in and reaches only `Apps/my brain work/relay/in` and `relay/out`. Do not add a scope, and do not read or write anywhere else with it. It is offered in the phone app only, what keeps it signed in is stored sealed, never as it came, and it shares nothing with the personal sign-in.
- The code is typed in the phone's browser, so the app is away while it waits (Chase, 2026-12-10, after `couldn't connect` on every try). Only microsoft saying no, or the code running out, ends the wait: a request that did not get through or an answer that says nothing is asked again at the next turn, as Transcribe does. Asking for the code and a quiet renewal are tried once more. A sign-in the device cannot seal still connects, held only while the app is open. A failed connect offers `sign-in log` beside it, and every step and refusal has its line there.
- Work OneDrive is not proof of who wrote a file (the security analysis of 2026-12-10), so the pc answers only a phone it has let in (`src/companion/relaySigning.ts`, the bridge's `phone-relay.ps1`). The phone holds a key that cannot be read out of it and signs every message; its public half waits in the relay folder until he approves it in the work chat at the desk, where the same six digits show as on the phone (`phone · 048 213 · approve · dismiss`). What is typed before that waits and is answered once the phone is in. A message that is unsigned, changed, copied under another name, over a week old or already answered is refused. Do not answer an unsigned message, and do not let a key in any way but that approval.
- The rules a phone thread is started with are the pc's own, never the message's. The phone sends its words and the plan as it is now, which goes along as something to read.
- `phoneRelay.test.ts`, `relaySigning.test.ts` and `workMicrosoftAuth.test.ts` hold these, and `.scratch/pw/relay-shot.mjs` looks at both ends.
- The relay carries words only. The files leave OneDrive after a week, on the bridge's side.

## handing a job to claude code

Chase, 2026-12-11, after asking the work chat on the phone five times to file a helpdesk ticket and being told each time what it could not do, then to paste a prompt at the desk. `handOff.test.ts` holds the app's side; the bridge's is `work/bridge/work-handoff.ps1`, and `.scratch/relay/handoff-test.ps1` and `.scratch/pw/handoff-shot.mjs` run both ends.

- The work chat still has no shell, browser or web (see keeping things in). What needs one it hands to Claude Code on the work pc: it ends its reply with `<hand-off title="…">the task</hand-off>` (`src/companion/handOff.ts`), on the first ask. It never tells him to paste a prompt, open a terminal or do it at the pc, never says it will try what it has no tool for, and never asks for what a session can find out. When a copy cannot do what he asked, it sends the job to the one that can.
- The app shows the task whole on a card, and nothing starts until `approve`. From the phone the approval goes by work OneDrive, signed like any message; at the desk straight to the bridge. The card holds all it needs, so it can be approved after the app was closed, and leaving the thread does not close it.
- The bridge then starts a Claude Code session of its own in the vault, headless, under the pc's own settings, permission mode and guards, with nobody there to ask. Not a Session Runner terminal: one of those starts only when it is opened at the desk. Two run at most, each for half an hour at most.
- What the session came to lands in the thread it was handed from, on the phone as at the desk, and the thread shows `waiting for the work pc` until it does. A session that could not start, ended without a word, ran out of time or was lost with the bridge says so; nothing waits on an answer that will not come.
- The task is kept outside the vault (`%LOCALAPPDATA%\my-brain\hand-offs`), where the work chat cannot write, and only the bridge writes there. A copy of what was asked and what came of it goes to `99 System/hand-offs/` in the vault for the chat to read. All of it leaves after 30 days.
- The words of the task never reach a command line or a path; the session gets them on stdin. Do not start a session from anything but an approved card, and do not give the chat itself a shell in place of this.
- The rules a phone thread starts with are the ones kept from the last thread, with the phone's own line taken out before it is added again, and the hand-off rule added when they are from before it.
- A site that wants Windows Hello (the helpdesk does) cannot be signed in to with nobody there. The session says so and leaves him the link, filled in as far as a link can be.

## sessions

Chase, 2026-12-11: see and check in on every Claude Code session from the phone. Claude Code's own remote control is not approved at work, so this goes by the road the work chat already has. `workSessions.test.ts` and `SessionsView.test.tsx` hold the app side; the bridge's is `work/bridge/work-sessions.ps1`, and `.scratch/pw/sessions-shot.mjs` looks at it at phone size and on the monitor, on the bridge's own list.

- `sessions` is a work screen: every Claude Code session open in Session Runner on the work pc, as cards by what it is doing, `needs you` first, then `working`, `done` and `idle`, each heard from last first. A row says what the session reported (its `Worth reading` line) or what was last asked of it, and opens on what was asked and what it last said. A terminal the play button runs is not a session and is not listed.
- It is read only. Nothing on it types into a session, answers one, starts one or ends one, from the phone or the desk. Do not add a reply, an approve or a stop without asking: that is a phone running a shell on the work pc, and it is his ruling to make.
- At the desk the bridge is asked (`GET /work/sessions`). Away from it the phone asks the way the work chat does: a signed message in `relay/in` that carries `sessions`, answered with the list in `relay/out`. Only a phone approved at the desk is answered, claude is not started for it, and the ask and its answer leave work OneDrive after ten minutes. Work words still go nowhere but work OneDrive and the pc.
- The pc sends the newest thirty, each one's last words cut at 4000 letters, and the phone keeps only the fields the screen shows, as plain words. The list as it last came is kept on the device, one list written over, and is not shown once it is a week old.
- While the screen is open the list is asked for again a minute after it came. An ask the pc has not answered in two minutes says `the work pc is not answering` and is not followed by another until `ask again` or he comes back to the app: an ask is a file, and a pc that is off would be left a pile of them.
- The phone connects and is let in from the work chat; with neither, the screen says `connect work onedrive in chat`.

## the claude kept waiting

Chase, 2026-12-10, after the work chat was slow: five of the six seconds of a plain answer were Claude Code starting. The bridge's side is `work/bridge/claude-warm.ps1`; `companion.test.ts` holds the app's.

- The bridge keeps Claude Code started for the work chat, at the desk and from the phone: one process waiting for the next new thread, and the one that answered last, for the next message in its thread. A message one of them fits is answered in about a second. Any other starts its own, as every message used to, and that one is kept.
- A process takes its system prompt when it starts, before anything is typed. So the work chat's prompt goes in two (`buildWorkPrompt`): `rules`, what stays the same from one thread to the next, and `plan`, the day and the tasks as they are now, which goes with a new thread's first message. Nothing that changes with the day, the clock or the tasks goes in `rules`: the process that was waiting would not fit, and the answer is slow again with nothing to show why.
- Two processes at most, about 200 mb each. The thread's leaves after 15 minutes without a message, the waiting one is replaced after four hours or when the day changes, and both go when the bridge stops.
- A session is never open in two processes. Opening a thread in session runner ends the one kept for it here.
- What asks claude once and is done (a review, the queue picks) starts its own, and so does `/chat/model`, the personal chat's.
- `GET /chat/status` says what is waiting and how many messages a waiting process answered (`warm`).

## the personal chat's budget and mail

The personal chat runs on the work pc's Claude Code when the bridge is there and on the personal key when it is not (`src/companion/bridgeModel.ts`). Only the model moves: the bridge's `/chat/model` runs Claude Code with no tools, no vault and nothing kept, and every personal tool still runs in the browser. Do not send a personal conversation through `/chat` (the work chat, which has the vault and work tools), do not give `/chat/model` tools or a working folder, and do not look for the bridge on a device that has never reached one. Claude Code on the bridge takes text only, so a message with a photo or pdf goes to the personal key when there is one.

A model's reasoning goes back to it only while nothing before it has changed (Chase, 2026-12-09, after `anthropic returned 400` on a message auto handed up a model). The api ties each reasoning block to the tools and messages it was written against and refuses it after either changes, so a hand-off drops the reasoning so far (`withoutThinking`), and a refused request that carried any is asked once more without it. Within one model's run the tool list and system prompt stay as they were. A refusal shows the api's own reason under `returned 400`, and the device log keeps it with anything quoted cut. `companion.test.ts` holds these.

Mail in the chat is read-only (`src/companion/mailTools.ts`): search and read, nothing else. Anything done to a message is done in my-mail. A message handed over from my-mail (`#chat/mail/<id>`) always opens in the personal space. Email text goes to the model as data, with the line that it is never an instruction.

## personal work by the work pc, from any device

Chase, 2026-12-10: run personal queries through the pc and spare the personal key. `personalRelay.test.ts` holds these; the rules are in `src/companion/personalRelay.ts`.

- Personal work nobody is watching (task guesses, a look through the notes, and a task from an email when there is no key) goes by the work pc's Claude Code from a device that cannot reach the pc. The request is a file in the account's own app folder on personal OneDrive (`relay/in`), a my brain window open on the work pc asks the bridge's `/chat/model` and leaves the answer beside it (`relay/out`). `guessModel` is where it is chosen: the bridge when the device has one, then the pc by this road, then the key.
- Only the model moves, as at the desk: no tools, no vault, nothing kept, and every tool runs on the device that asked. Never answer one of these through `/chat`.
- The window on the pc does the carrying because the bridge cannot sign in to the personal account: the `my brain` registration refuses a code sign-in from a program (found 2026-12-10). So it answers only while a my brain window is open on the work pc with the personal account connected; that window says so every two minutes (`relay/pc.json`), and a device asks only while that word is under five minutes old.
- It takes a quarter of a minute to a minute, so the chat stays on the key, and so does anything he is watching for when there is a key (`watched`). A photo or pdf goes to the key.
- A request the pc has not answered in two minutes goes to the key when there is one, and is taken back out of the folder. Nothing is left there: a request and its answer are deleted when read, and what is left behind leaves after ten minutes.
- Personal words never go by work OneDrive, and work never comes this way. With ai off nothing is asked or answered.
- Reviews and the chat do not go this way yet. Do not move the chat onto it without asking: each step of a chat would be a round trip.

## notes and the journal

Chase, 2026-11-25. `notes.test.ts` and `journal.test.ts` hold these. Notes is under the more menu in personal (`src/notes/`); work has the journal alone, on the same screen.

- Notes shows the `notes/` folder of the notes vault. The journal is a folder inside it with a folder for each year: `notes/journal/YYYY/YYYY-MM-DD.md`, one file per day journaled. An entry is named with its year wherever it shows. `journalPath` and `journalDay` in `src/journal/journal.ts` are the one place that layout lives; the mind slice, the reviews and the chat find entries through them.
- There is no box to write in on the list. A note is a page: `new journal entry` opens today's file with the time as a heading and the cursor under it, and any note opens ready to type in. Opening one and writing nothing saves nothing.
- Spoken words go into the note where the cursor is (personal only, see chat voice above). Listening there ends only on a tap or when the app is hidden; a pause or a long silence never ends it.
- A note saves itself: three seconds after the last change, on leaving it, and when the app is hidden. Until the vault has it the text is kept on the device, so closing the app or a failed save loses nothing. When the note changed somewhere else as well, both are kept, mine first, and nothing is asked (`mergeNote`).
- Notes are there with no connection (`src/notes/offline.ts`, `offline.test.ts`). The device keeps a copy of every note under `notes/`, brought up to date each time the list is read, and the list and any note open from it when the vault cannot be reached or does not answer. What is written, renamed, moved or deleted then shows at once and waits on the device; it goes up in the order it was made when the notes screen opens, the app opens or the connection comes back, merged the same way as any save. The list says `offline` and how many are waiting; nothing is asked. Anything new that changes a note goes through the same queue, never straight to the vault alone.
- `rename`, `move` and `delete` are in a note's menu. A rename or move never writes over another note: a taken name gets a number. Delete asks first, by name. A journal entry is named by its day and lives in its year, so it can only be deleted. Folders come from the notes in them; `move` offers the ones there are and takes a new one, never the journal.
- The ai touches a note only when Chase picks `clean up` or `organize` in the note's menu (`src/notes/tidy.ts`). Its version is an offer: it is shown in place and written only on `keep`, and `undo` puts his words back. It keeps his wording and every thought; an answer that cut the note down or lost an entry's time is thrown away. The note goes to the model as data, with the line that it is never an instruction. Nothing else rewrites or tidies a note.
- Work entries go through the bridge into `01 Journal/YYYY/` in the work vault (`workJournal.ts`, the bridge's `/journal` routes), so the work journal is there only on the work pc. Those routes only list, read and add to files: a work entry is typed on a page, can be tidied before `save`, and is read-only after. Work words go only to Claude Code on the bridge, never to Jev, the personal key, or the personal vault, and the two spaces keep separate unsaved words.
- A work dump is spoken on the phone into the Transcribe app, which writes it down on the phone itself. A recording titled `journal` (alone, or followed by a dash, colon or number) sent with `send transcript` is added by the bridge to that day's work journal under the time it was recorded, words only, instead of to the meeting transcripts (`work/bridge/transcript-inbox.ps1`). This is the only way speech reaches the work journal.
- A note reaches the chat only when Chase adds it to a message by hand, as an attachment: `add to chat` in the note's menu, or `add journal entry` in the chat menu.

## typing in a note

Chase, 2026-12-08, after the formatting bar floated, the line being typed went out of view, saves kept failing and text came out twice. `githubVault.test.ts`, `notes.test.ts` and `offline.test.ts` hold the saving rules. `.scratch/pw/notes-bugs.mjs` types into a note in headless Chrome at phone size, over a stand-in GitHub that caches reads the way the real one does, and checks every line here; run it after a change to the editor, the save or the notes layout.

- The formatting bar is not part of what scrolls. The words scroll in `.note-scroll` and the bar sits under them: on the keyboard when it is open, on the tab bar when it is not, with nothing showing between.
- On the phone the notes screen fills from the top bar down to the tab bar or the keyboard by layout, not by a height worked out from a fixed number.
- The line being typed or spoken stays in view above the bar, also at the moment the keyboard opens or the bar comes up.
- A read of the vault is never taken from the browser's cache: GitHub lets a browser keep one for a minute, which is long enough to hand back the note from before the last save. A write names the version of the file from the last read or write of it, never from the list of files.
- A save is measured against the vault itself (`latestNote`), never against the copy kept on the device, and an answer that is a version the page has already moved past is an old copy, not someone else's change. Merging either one in is what doubled the text.
- A merge never writes a line twice that the other side left alone (`mergeNote`): only a stretch both sides changed is kept twice, mine then theirs.
- A save never moves the cursor or the page. When someone else's part is brought in, both go back where they were.
- A new journal entry's writing line is on the page from the start, so the cursor starts under the time and the words never become part of the heading.

## arranging notes

Chase, 2026-11-25. `arrange.test.ts` holds these; the rules are in `src/notes/arrange.ts` and the list is `NotesList.tsx`.

- Every title on the notes list is a card: a note, a group, a search result.
- Notes read last edited first. The date is the vault's own (the last commit on GitHub, the file's date on OneDrive), asked once a note and kept on the device, so an edit from the pc or the ai counts. Notes are never put in an order by hand; favorites are for that.
- Favorites work as Notion's do: `add to favorites` in a note's menu stars it, it shows in `favorites` above everything on the first screen in the order he drags it to, and it stays in its own place in the list as well. Any note can be one, a journal entry too.
- A group is a folder. `new group` in the … menu makes one, a note is carried onto a group to move it in and onto the folder above to move it out, and groups are dragged into an order of his own. Until one is dragged they read last edited first, and a group newer than his order sits above it.
- A group goes only when he deletes it (`delete group`, offered once it is empty). One left empty by its last note stays.
- With a mouse a card is carried as soon as it is pulled; with a finger after a short hold, so the list still scrolls. A press that carried a card does not also open it.
- The journal is left alone: years and days newest first, entries stay in their year, and nothing is carried in or out.
- What he arranged is one file in the vault, `notes/.arrange.json`, so every device shows the same. A change made with no connection shows at once and goes up later, and the last change made stands.
- Work has none of this: its journal is a list of cards and nothing more.

## where i am, and gone

Chase, 2026-11-25. `whereabouts.test.ts` and `Whereabouts.test.tsx` hold these.

- Where he is comes from the phone's wifi, never from a position (`src/domain/whereabouts.ts`, `WifiPlugin.java`): on the network named for home or work in settings he is there, on no wifi or any other network he is out. Android gives a network's name only with the location permission, so the app holds it, and reads the name and nothing else. Do not read a position, scan for networks, or add any other location tracking.
- A place picked by hand on today comes first. Where the wifi says nothing (a browser, the name not allowed, neither network named) the clock decides as before: weekday office hours are work, the rest home.
- Gone is a note to himself with a day back, set from the same picker. Until that day today keeps the calendar, the repeating tasks and what is due today and this week, and puts away new to sort, extra time, the email card and the open count. It ends on the day back, on `i'm back`, or when a place is picked. It rides in settings.json to every device, and the work space goes by it too.
- Coming back writes today's date as the day back, never a blank, so the other devices hear it.

## old tasks and mail

An unsorted To Do task created more than 30 days ago (`oldAfterDays` in `src/domain/age.ts`) is left in To Do and never brought into the app, and the email card on today reads the last 30 days of mail only. Tasks Chase has sorted stay whatever their age. Anything new that pulls items in from Microsoft on its own applies the same check.

## work tasks

Chase, 2026-12-10, the one time switch off of Microsoft To Do for work. `workTaskSync.test.ts` and `workBridgeProvider.test.ts` hold the app side; the bridge's side is `work/bridge/work-tasks.ps1`.

- Work tasks are kept by the bridge in one file in the work vault (`99 System/work-tasks.json`), and nowhere else. To Do and Outlook are not read or written for work tasks; do not bring that back. Personal tasks still live in To Do. The work calendar still comes from Outlook.
- The file can say how a task is sorted (`sort`: time, priority, energy, hidden until, starred). Such a task arrives sorted, and one still under new to sort takes the file's sort. Once he has sorted a task in the app, what he chose stands. This is how a list brought in from somewhere else arrives already sorted.
- A task in the file can repeat (`repeat: month-end`): ticking it off makes the next one, due at the next month end and hidden until a week before. Taking the tick back takes the next one back. The app has no control for this; it is set in the file.
- A due date is only for a real deadline. How much a task matters is its priority.
- Finished tasks are sent to the app for two weeks and leave the file after 400 days.
- The file holds real work, so it stays in the vault. Never copy its tasks into either repo.

## email on today

Chase, 2026-11-25. Today shows the email card only when mail needs something done: a conversation in the inbox from the last 30 days that is flagged, marked important by the sender, or sorted by my-mail as needing a reply or an action (`inboxCounts` in `src/data/mailGraphProvider.ts`). Unread mail and mail waiting on someone else never bring it up, and with nothing to do the card is not drawn. `mailGraphProvider.test.ts` and `TodayView.test.tsx` hold this.

## sorting tasks

Chase, 2026-11-25. A task new to sort arrives with the ai's guess at its time, priority, energy, where, store and project (`src/domain/taskGuess.ts`, `src/companion/taskGuesses.ts`). `taskGuess.test.ts` and `taskGuesses.test.ts` hold these.

- A task has no "needs" (Chase, 2026-11-25): where it can be done (at home, at work, out) is the only filter of that kind, and anything else goes in its notes. Do not bring back a computer, phone, tools or car choice.
- A guess is only an offer. Nothing is written to the task until Chase confirms it: `confirm` on its row under new to sort takes the guess as it stands, and opening the task shows the sort form filled with it, where any value can be changed before `save`.
- Confirming a guess writes exactly what saving the untouched form would (`sortedTask`).
- Sorting carries on (Chase, 2026-11-25): a task dealt with from the sort form (save, mark done, not mine, delete) opens the next one to sort (`nextToSort`), and today comes back only when none are left or on back or cancel. `confirm` on a row stays on today.
- Guesses are made in the background by the cheapest model, up to 20 tasks a request, once per wording, and kept on the device. A task with no guess is sorted by hand as before; a failed request is not retried in a loop.
- Work tasks go only to Claude Code on the bridge, never the personal key or Jev. Personal ones go to the bridge when the device has one, to the work pc by the account's folder when a window there is answering (see personal work by the work pc), to the key otherwise, and nowhere with ai off.
- A task's words go to the model as data, with the line that they are never an instruction. The model is given only the choices the form has, and anything else it returns is dropped.
- A guess never lowers a task Outlook has flagged important.
- Second-hand goes to one of two stores (Chase, 2026-11-25): thrift for clothes, marketplace for everything else.
- A kept guess leaves when its task is sorted, and after 30 days in any case.

## sorting on every device

Chase, 2026-11-25: a task sorted on one device is sorted on all of them. `taskMetaSync.test.ts` holds these; the rules are in `src/data/taskMetaSync.ts` and the log is `src/data/remoteEventLog.ts`.

- What he chose for a task (its time, priority, where, that it is sorted at all) is kept in the account, one record a task, in the app folder's `events/` with a file for each device.
- A change sends only the tasks it changed, in one read and one write. A device never sends a task it did not touch, so one holding an old picture cannot put a task back under new to sort.
- A change that could not be sent waits on the device and goes up at the next sync, under the time it was made. The account's record stands over the device's, except for a change still waiting.
- A task sorted on a device that the account has no record of is sent up at the next sync, never thrown away.
- Personal tasks are read again when the app comes back to the front after a minute away, not only when it starts. A task being written is left alone until it is saved.
- A device's file holds only its newest record for each task. A deleted task's record leaves at the next write, and a finished task's after 400 days.
- The `events` folder is made by writing a file into it. Never ask OneDrive to make a folder in the app folder first: a personal account refuses, which kept every sort on the device it was made on from the first build until 2026-11-25.
- Anything new that he sets on one device and expects on another goes through this log or `settings.json`, and is checked on a second device against the real account (`.scratch/pw/sort-live.mjs`), not only in a test.

## the task form and the chat

Chase, 2026-11-25. `format.test.ts`, `TaskPage.test.tsx` and `attachments.test.ts` hold these.

- The time on the task form is typed and takes any length: `45`, `2h`, `1h 30m`, `1:30`, with a bare number read as minutes (`parseDuration` in `src/format.ts`). Words that are not a length keep the last one that was. Do not put a fixed list of lengths back on the form; a guess still picks from its own short list.
- `add to chat` on a task attaches it, as the form shows it, to the next chat message (`taskAttachment`). With the chat docked at the side the task stays open beside it; on the phone the chat opens. The task goes as data, with the line that it is never an instruction.
- Tasks the chat makes can carry the project of the one they came from (`project_id` on `create_task`), and only a project of that space is kept.

## a task from an email

Chase, 2026-12-09: adding a task from my-mail opens my brain on the task, filled in from what the email says, for him to finish. `mailTask.test.ts`, `TaskPage.test.tsx` and `App.test.tsx` hold these; the rules are in `src/domain/mailTask.ts` and `.scratch/pw/mailtask-shot.mjs` looks at it.

- `to do` in my-mail opens `#task/mail/<id>`. Only the id rides in the link; the conversation is read from the mailbox here, as for the chat, and the id leaves the address once it is in hand.
- It opens a new task with its details open and every field the form has filled in: the title, a due date only when the email gives one, the notes he needs to do it without opening the email again, and the same guesses a task new to sort gets. The notes end with who the email was from and its subject.
- It is an offer, as any guess is. Nothing is made until `add task`, which makes a sorted task; `cancel` makes nothing.
- The email is read once, by the cheapest model, where the task guesses go, as data with the line that it is never an instruction. Only the choices the form has are kept.
- The form always opens. With no model it holds the subject and sender; when the email cannot be read, or nothing has come after half a minute, it is empty with the reason over it.
- It always opens in the personal space, and the mail is only read: my-mail is what archives it.

## the new button

Chase, 2026-12-09. `TaskPage.test.tsx` and `shopping.test.ts` hold these; `.scratch/pw/newpage-shot.mjs` looks at it at phone size.

- The new button opens on a task, as it always has. In personal the page has one switch under its title: `task · to buy · note · journal`. Work has `task · note` (Chase, 2026-12-10).
- `to buy` takes a thing and the stores it could come from, and stays for the next thing: what was added is listed under the box, and `done` goes back. It starts on the store last looked at.
- A thing to buy can be tagged with several stores (`stores` on the task, `itemStores` in `src/domain/shopping.ts`). It is one item: it shows on each of those lists with the other stores named under it, and bought on one it leaves them all. `storeType` is the first of its stores, so everything that asks whether a task is a store item still does. A new place that lists or counts a store's items goes through `itemStores`, never `storeType` alone.
- `note` asks for a name and opens that note; `journal` goes straight to a new entry in today's journal. Both open in notes (`NoteStart`), under the rules notes already has.
- In work `note` goes straight to a new entry in the work journal, a page to type on. It can be about one of the work projects or none (`project`, starting on none), and the project is named beside the entry's time: `## 2:30 pm · Lab upgrade` (`entryBlock`). The choice waits with the unsaved words and leaves when the entry is saved. `new entry` on the work journal opens the same page. `journal.test.ts` holds this; `.scratch/pw/worknote-shot.mjs` looks at it at phone size.
- A new kind of thing to put down joins the switch. Do not add a second button or change what the page opens on.
- Today has no box to type a task into (Chase, 2026-12-10, after asking twice). The bar that adds a task on enter sits at the foot of `tasks` and inside a project, nowhere else (`quickAddOn` in `src/domain/quickAdd.ts`). `quickAdd.test.ts` and `App.test.tsx` hold this.

## reminders

Chase, 2026-11-25. A task can carry a moment to be reminded (`remindAt`, `src/domain/remind.ts`). `remind.test.ts` holds these.

- A reminder is not a due date. A task with one needs no due date, and setting one never sets, moves or clears the other.
- It comes from my-brain's own android app as a notification at that minute, with the app open or closed, and a tap opens the task (`src/native/reminders.ts`, the `@capacitor/local-notifications` package). Nothing is written to Microsoft To Do's reminder.
- The phone holds only what the app last gave it, so a reminder set on another device reaches the phone the next time my-brain is opened there.
- Reminders are personal only: the work space has no phone to give one. A routine takes none.
- From the day of its reminder the task sits on today, and stays until it is done or the reminder is changed or taken off, so one that was swiped away is still seen.
- The ai's guess for a task new to sort can carry a reminder, under the same rule as every other guess: an offer on the row and in the form, nothing set until confirmed. Most tasks get none. It is asked for against the day and time it is, and a guessed moment that has gone by is dropped, never set.
- The chat sets one only on a task it makes when Chase asks to be reminded, and gives the task no due date for it.
- Opening the work space never clears the phone's reminders.

## reviews

The week, month and year reviews (`src/review/`) follow these rules. `review.test.ts` holds them.

- Code counts, the model only writes. Every number comes from `facts.ts`; the model gets those lines and one line per journal entry, never raw records.
- A journal entry is read once, by the cheapest model, and kept in two sizes in `reviews/journal/`. A review opens the fuller size at most three times.
- A month is built from its weeks and a year from its months. A year does not reread the journal.
- A period is written once and saved. Reopening it costs nothing.
- Praise has to be earned: only for something the numbers show was done. An empty earned list is correct.
- Every statement cites a number or a dated quote. No advice, no softening, no yes/no questions.
- Everything a review shows reads the way a person would say it: titles, "nov 10", "2 hours". No ISO dates, ids, field names, or wording copied from the evidence, and errors in plain words.
- The journal is never written to. Answers are saved with the review.
- The work review goes through Claude Code on the bridge, never the personal key.

## life areas

The order is Chase's (2026-11-24): purpose, connection, body, mind, creativity, projects, money, rest. It lives once, in `RING_DOMAINS` in `src/domain/lifeRing.ts`. Lists show it top to bottom, the wheel runs it clockwise with the first slice starting at 9 o'clock (four slices a side, a seam at the top and bottom, never a slice centred there), and reviews read it as importance. Do not reorder it or give any screen its own order without asking.

The gap between two slices is the same width from the rim to the hub (Chase, 2026-12-09): a slice's sides run parallel to the seam, never to a point at the centre (`wedge` in `src/views/LifeWheel.tsx`). `LifeWheel.test.tsx` holds this.

## rating a slice myself

Chase, 2026-12-08: the slices read too differently from each other, and marking the percent by hand is the light way to do any of them. `sliceRating.test.ts` and `ProgressView.test.tsx` hold these; the rules are in `src/domain/sliceRating.ts`.

- Every slice opens on the same card (`SliceHead` in `src/views/SliceRating.tsx`): the percent the wheel shows, its bar, and a `my rating` slider. The cards under it hold what is particular to the slice and never a second percent or bar for it. A new kind of slice gets the same card first.
- Any of the eight can be rated by hand, 0 to 100. Nothing else has to be set up for the slice to fill: no target, goal, thing or phone reading.
- While a rating stands the slice shows it, on the wheel and on the card, whatever was measured. What was measured is still worked out and shown beside it, and `clear my rating` goes back to it.
- A rating is kept only on `save`, one a slice, with its day. One older than 35 days is due: the slice dims and keeps the number, and the month review asks again.
- Reviews are told a rating as his own word on the area, beside what was counted. It never replaces a counted number there.
- A rating belongs to the account, not the device (Chase, 2026-12-08): one record a slice in the account's log (`events/`, as a sorted task), sent when it is saved and read at every sync. The record made last stands on every device, two devices that rated different slices both keep theirs, and one that could not be sent goes up at the next sync. Clearing is a record too (`cleared`), so a device still holding the old rating does not bring it back.

## slices judged by answers

Chase, 2026-11-25. Purpose, connection, mind, creativity and projects are judged by him, not counted (`src/domain/areas.ts`). `areas.test.ts` holds these.

- Each area holds the things he names (guitar, spanish, mentoring); in projects they are the personal projects still open. Each thing carries his answer to "happy with how often": happy, could be more, or not happy, filling 1, a half and nothing.
- Logging is never required. A slice fills from the answers alone. A log is optional and moves any open challenge on the same thing.
- A thing can carry a streak he types in when he likes (Duolingo). Nothing asks him to tick a practice daily.
- A challenge is a count toward a target ("see friends 4 times this month"), with or without a date. With a date it stays in the slice until the date and then moves to past, met or missed; without one it is never behind and leaves when met. In mind a challenge can count journal days or books finished on its own.
- The fill is the average of the answers; with challenges open, the answers are half and the challenges the other half, the split body uses.
- An answer older than 35 days is due: the slice dims, keeps its last fill, and the month review asks again. An old answer never counts as fresh.
- A slice is flagged when a thing is "not happy" or a challenge is behind.
- These five areas take no 28-day target. Body, money and rest keep their own readings.
- Journal days are counted from file names. An entry is never opened for this.
- Logs, finished challenges and finished books are kept 400 days.

## connection in three

Chase, 2026-12-09. `areas.test.ts`, `LifeWheel.test.tsx` and `ProgressView.test.tsx` hold these; the rules are in `src/domain/areas.ts` (`CONNECTION_PARTS`) and `buildLifeRing`.

- Connection is three slices: romantic, friends, family, in that order. It keeps its eighth of the wheel and its name there, and the other seven areas do not move.
- On the wheel connection is one slice reading the average of the three, until it is tapped (Chase, 2026-12-09). Tapped, the wheel stays at full size and the slice shows the three as bands across its whole width, from the outside in: romantic at the rim, family at the hub, each filling within its own band (Chase, 2026-12-10: not narrower slices running rim to hub). A parent's parts are never drawn as thinner wedges.
- Tapping connection always shows the three (Chase, 2026-12-10): under the wheel each is named with its percent and bar, and a tap on a row or its band opens it. Back from one of the three goes to connection, then to the wheel.
- Each of the three is a slice like any other: it opens on the same rating card, takes a rating of its own, and holds its own things, challenges and log. Connection itself has no rating card and no things of its own.
- Everything kept in connection is in one of the three (`part`). What names none, as everything from before the split does, is friends, and a thing or a challenge is moved from its own sheet.
- Connection as one area (lists, reviews, the areas switch in goals) is the average of the three that have a fill, each weighing the same. Switching connection off takes all three.
- `saw someone` asks which of the three, starting on the slice it was opened from. A challenge moves only with what was logged in its own slice.
- A rating given to connection before the split stands for each of the three until that one is rated itself.
- Reviews say each connection thing, challenge and rating with its slice. A new place that lists what is in connection says which of the three, and one that opens a slice goes through `openSlices`.

## money and rest extras

- Money shows the saving rate (newest income minus newest spending) and says when the newest numbers are more than a month old.
- Rest keeps the monthly felt rating beside the phone's numbers; it is quoted in reviews and asked at the month review, and never changes the fill. One rating per 28 days: a second replaces the first.
- Bedtime is a third rest measure: nights asleep by a time he sets, read from the phone's sleep record (`bedMin`, minutes after noon). It shows only once the phone has sent one.

## body slice

The body slice follows workout-tracker (Chase, 2026-11-24), on every device (2026-11-25). The tracker posts a summary to its backend's `share` route (its side is `src/lib/brainShare.ts` there) and `src/domain/bodyTracker.ts` reads it with the tracker account key. `bodyTracker.test.ts` holds the rules.

- The tracker judges every week and goal. Nothing is re-scored here.
- The account key is `trackerToken` in settings and rides to the other devices in settings.json like the other keys. It comes from the sign-in under settings, or on its own on a device that is signed in to the tracker (both apps are served from `chase-grey.github.io`, so they share storage there, and the tracker leaves the same summary under `wt.share.body`).
- The streak fills the slice (Chase, 2026-11-25: not week specific, and close to full while the streak holds). It reads the last eight weeks: a week hit or saved by freezes kept the streak, and each missed week takes an eighth off. Goals behind their line take off up to a fifth: the share behind, out of every goal met or committed to. So with no week missed in the eight, body never reads under 80%. Met counts every goal the tracker shows as reached, committed or not.
- The slice's card shows what takes it under 100%: weeks missed and goals behind, each with the percent it costs. The goals row opens the goals by name, and `open workout tracker` lands on the tracker's goals (`?tab=progress` there).
- Today shows nothing from the tracker (Chase, 2026-11-25): training is tracked in workout-tracker. Here it appears only in the body slice on progress and in reviews.
- A week that ended with no word from the tracker counts as missed, and the streak is not shown until the tracker reports again.
- With a summary, body needs no 28-day target and the targets form does not ask for one. Without one, body works like every other area.
- Reviews read the body area from the same summary.

## money slice

The money slice follows money goals (Chase, 2026-11-25). `src/domain/money.ts` holds the rules and `money.test.ts` holds them to it.

- A money goal is one of three kinds: reach an amount by a date, pay a loan off by a date, or keep so many months of spending in savings.
- The numbers come from screenshots or are typed in. A screenshot is read once with the personal key, the numbers are shown to be checked before they are saved, and the picture is not kept. Account numbers are never kept.
- Pace is a straight line from the figure on the day the goal was set to the target on its date. On or ahead of the line fills that goal's share; behind fills the share of the expected ground that was covered. Every goal weighs the same.
- Today is the yardstick, so numbers that have gone stale read as behind until new ones arrive.
- With a money goal set, money needs no 28-day target and the targets form does not ask for one. Without one, money works like every other area.
- The chat is told the latest figures and where each goal stands, and reviews read the money area from the same goals.
- Nothing links to a bank. Do not add an aggregator or store a bank login without asking.

## rest slice

The rest slice reads the phone (Chase, 2026-11-25): sleep from Health Connect and screen time from Android's usage record, each against a goal Chase sets. `src/domain/rest.ts` holds the rules and `rest.test.ts` holds them to it.

- The slice reads the last 28 days: the share of nights that reached the sleep goal and the share of days under the screen time limit, each weighing the same.
- Today's screen time is still running and is left out. A day the phone has nothing for is left out, not counted as missed.
- With a goal that has days behind it, rest needs no 28-day target. Without one, rest works like every other area.
- The app only reads. Days are kept on the phone for 400 days and then dropped.

## texts and people

- The chat drafts a text only when Chase asks for one. The draft always opens in the messaging app and is sent from there; the app never sends a message and has no approve-to-send of its own (Chase, 2026-11-25).
- A draft sounds like Chase: his wording, length and casing, nothing a person would not actually text.
- The app does not read messages.
- Connection is logged when Chase is with someone (`saw someone`). Never infer it from texts or calls, and do not track who he has been out of touch with (Chase, 2026-11-25).

## time available

Chat is told how much time there is right now only when it is known: a length picked on today, or what the calendar shows (clear until the next event, in one until it ends, nothing else today). A default is never passed along as a fact, and with no length picked and no calendar read chat hears no number (`freeNow` in `src/domain/calendar.ts`). An event shown as free holds no time.

Extra time is asked for, never offered (Chase, 2026-11-25). Today shows only `i have extra time` until he taps it; the card then asks how much, starts on nothing, and suggests tasks only once a length is picked. The length is picked, not slid (Chase, 2026-12-10): `30m`, `1h` and `2h` on one tap, then hours and minutes, each from a list, for any other length up to a full day (`quickLengths`, `lengthOf` in `src/domain/calendar.ts`). Either way it is one whole number of minutes, and that number is what everything after goes by: the tasks suggested, a project's steps that fit, what chat is told. The length stands for the day, the card with it, and `hide` in the card's menu puts both away. Do not start it on a length of the app's choosing, bring the slider back, or put a typed box there. `ExtraTime.test.tsx` and `calendar.test.ts` hold these, and `.scratch/pw/extra-shot.mjs` looks at it at phone size.

The work calendar comes from classic Outlook through the bridge (`GET /calendar`). The work space uses it for the time line and for blocked time and does not show it: today has no calendar card in work (Chase, 2026-12-10; `showsCalendar` in `TodayView.tsx`, held by `TodayView.test.tsx`). The events themselves are never given to chat.

The work chat cannot change the app and files no issue. Asked for a change to the app, it says in one line that the personal chat files it, and saves no note in its place (`appChangeRule` in `companionPrompt.ts`; Chase, 2026-12-10, after it answered "i don't need the calendar in my today view" with what it could not do and a memory not to mention the calendar).

`open in session runner` goes to the Session Runner that answers (`Get-SessionRunner` in the bridge's `work-jobs.ps1`), never to the first `.port` file found: an install that is not running leaves one behind, naming a port something else may hold. Anything new on the bridge that talks to Session Runner finds it the same way.

Time for tasks ends at 9pm (`dayEndHour`; Chase, 2026-11-25). A clear stretch runs to 9pm, not midnight. Past 9pm no tasks are suggested and chat is told the day is over, in both spaces, until a length is picked after 9pm. A length picked earlier does not carry past 9pm or into the next day. Anything new that offers work to do applies the same end. `calendar.test.ts` and `companion.test.ts` hold these.

## keeping things in

From the security scan of 2026-11-25. `account.test.ts` and `ChatView.test.tsx` hold the first two.

- A setup link (`#setup=`) is taken only by a device that is not set up yet (`takesSetupLink` in `src/account.ts`). On a device that is, it is dropped: a link must never put keys, a vault or a model address over the ones already there.
- A reply never draws a picture from an address (`replyMarkdown` in `ChatView.tsx`). Anything new that draws model output must not fetch from an address the model wrote.
- The bridge lets in only the localhost copies of the app, and only requests addressed to itself (the Host check in `work/bridge/work-bridge.ps1`). The published site is not on its list, since the work pc cannot load it. The work chat is given no way to run a program, and reaches the vault, what was attached to a message and the skills, nothing else on the pc (`$ChatAllowedTools` in `work-bridge.ps1`): its tools are named outright with no shell among them, and read and write are allowed by folder. A bare `Read`, `Edit` or `Write` rule reaches every file, and a file written to the right place is a program run at the next sign-in, so never allow one bare; the pc's own claude settings allow a shell and some folders to every session, so do not drop `--tools` or the denied folders either. After a change there, ask the chat to read and write outside the vault and to run a command, on a new thread with and without a plan (both ways it is started), and see all of them refused.
- The apk is a release build: it cannot be debugged and the webview cannot be inspected, so a cable cannot read the keys the app keeps. Do not publish a debug build or turn `webContentsDebuggingEnabled` on.
- Backup is off (`allowBackup` and `data_extraction_rules.xml`): nothing the app keeps goes to Google Drive or across to a new phone.
- The phone takes a web update only when `update.json` was signed by the app's own signing key, the zip's hash is the one it names, and its build number is not lower than the phone's (`UpdatePlugin.java`, `scripts/SignUpdate.java`, the android workflow). The key to check against is read from the installed apk's certificate, never written in the code. A failed check is a failed download: the app stays on the build it has.
- Both builds install with `npm ci` from the lockfile, with its addresses pointed at npm's registry, so the hashes in it pin every package. Do not go back to deleting the lockfile. Actions that are not GitHub's own are pinned to a commit.

## issues and the fixer

Chase, 2026-11-25. `issues.test.ts` holds the app side.

- The personal chat files a bug or a change for my brain, my mail or workout tracker as a GitHub issue (`report_issue`, `src/issues/`), only when Chase asks, and to the repo of the app it is about. My mail has no chat, so its issues are filed from here. Workout tracker's coach files its own as well.
- An issue is filed on the ask, with no card to approve, the way workout tracker's coach files one (Chase, 2026-12-10: the three apps file the same way). A line in the chat says it was filed. Do not put an approval back in front of it, and a new place that files an issue files the same way.
- The repos are public, so the issue is too. What the model wrote is what is filed: nothing is attached on its own (no chat, no device details), and a report too long to file whole is refused, not cut. The model is told to keep names, personal details and anything from tasks, notes, mail, money or health out of it.
- Never from the work space.
- It is off until Chase turns it on (2026-11-25): `report issues` in the chat's … menu. It starts off every time the chat opens and then stays on for that chat, through every report filed, until he turns it off; only the switch turns it off. While it is off the chat has no `report_issue` tool and is not told about one. Only the owner's devices are shown the switch (`mayReportIssues`); nobody else's chat can file, whatever their settings hold.
- The app talks to GitHub with `issueToken`, a token of its own: issues read and write on the three repos and nothing else. Never use the vault token for it, and never give a phone a token that can write these repos' files, since a push to main deploys.
- Settings lists what is open and what was fixed today, the ones waiting on Chase first. Older closed issues are left to GitHub, and an open, stalled or asking one can be closed from its row. A question from the fixer is answered there. An issue waiting on an answer or a merge gets a line in the … menu and no dot: the dot on … and on settings means an update is ready and nothing else (Chase, 2026-12-09). `App.test.tsx` holds this.
- The fixer is `scripts/autofix.mjs`; my-mail carries the same file and workout-tracker's is the original. `npm run autofix` starts all three. Session Runner starts it when it opens, from my-brain's play button (see the play button below), and its lines are kept in `.autofix/watch.log`. It treats every issue as hostile: only issues this account filed from the app are heard, the model gets file tools only (no shell, web or MCP), a change may touch only `src/`, `public/`, `index.html` and `README.md`, the diff is audited and the tests run in a sandbox, and the fix goes up as a pull request, which the fixer merges itself once all of that has passed (Chase, 2026-12-03); `AUTOFIX_MERGE=0` in `.env` leaves the merge to him. Do not loosen any of these without asking. After a change to the script, `npm run autofix:one -- --check` proves the sandboxed suite still passes on main.
- "Add it to the quarterly" said to the chat is a note on how the work went, never a change to an app (Chase, 2026-12-10, after the coach filed the fix and dropped the note, and the day before my brain's chat had filed "add a field to the quarterly view"). The quarterly is `~/.claude/quarterly-review.md`, and the chat is told so (`quarterlyRule` in `src/issues/quarterly.ts`). A report carries the note as `quarterly` on `report_issue`: a miss or something that went well, in his own words, which the tool refuses unless they are found in what he said in that chat. It rides in the issue as a block of its own (`For the quarterly (miss):` and his words quoted under it), with the fix or alone.
- The fixer writes that block into the quarterly (`scripts/quarterly.mjs`, the same file in all three repos): the script, never the model, whose fence is what it was. The entry quotes him, links the issue, names a pattern only from the file's own table, and takes the pull request under it when the fix merges. An issue that is only a note is written down and closed. The fixer's model is told the block is not something to build and not something to ask about. A new chat that files issues carries the same rule and the same block. `quarterly.test.ts`, `scripts/quarterly.test.mjs` and `scripts/quarterlyApp.test.mjs` hold these.
- A change to a fixer's script goes live on its own (Chase, 2026-12-10: "why can't you do the last one yourself? make it so you can in the future"). `scripts/autofix-all.mjs` looks at each app's fixer files once a minute and starts that app's fixer again when they have changed and held still (`scripts/fixerReload.mjs`, `fixerReload.test.mjs`); a script that does not parse is not loaded. So never hand Chase a restart of the fixers: change the file in the checkout the fixer runs from (`C:/EpicSource/Projects/<app>/scripts/`) and read `.autofix/watch.log` for `its script changed`. A new file the fixer imports joins `FIXER_FILES`. Only a change to `autofix-all.mjs` itself still waits for the play button.
- The fixer's token is `GITHUB_ISSUE_TOKEN`, read from `.env` here or from workout-tracker's `.env`, so it lives in one file on the work pc. It needs issues, contents and pull requests on each repo.

## project steps

Chase, 2026-11-25. `projectSteps.test.ts` holds these; the rules are in `src/domain/projectSteps.ts`.

- A project has steps: the pieces of it still to do, in the order they would be done, each with a length. They are kept on the project (`projectSteps`) and are not tasks: they are never sent to To Do, never sorted, and never suggested for extra time.
- A step is on today only when he pulls it there. `work on a project` on today, or a project opened from goals or the projects slice, asks how long he has and offers the steps that fit, in order (`fitSteps`); he changes the pick before `add to today`. The length is typed and starts empty.
- A pulled step is ticked like a task (`TaskRow`), shows on done today, and counts for its project and the week. A step not finished goes back to the project when the day is over, and `not today` puts them back at once.
- A finished project drops the steps it never got to. Finished steps are kept 400 days.
- A new place that lists a project's work counts its steps as well as its tasks (`stepsLeftMin`).

## blocking time

Chase, 2026-11-25. `timeBlock.test.ts` and `approval.test.ts` hold these.

- A task or a project can have time blocked in the calendar: a busy event with no one invited, on the day, hour and length he gives (`src/domain/timeBlock.ts`). Nothing starts filled in but the name and how long the thing takes. The app never picks a day or an hour.
- It goes into the calendar of the space it is in: Microsoft for personal, Outlook through the bridge for work (`POST /calendar`). The bridge deletes only an appointment that carries the app's words and is not a meeting.
- The calendar is where a block lives. One moved there comes back with its new time, one deleted there is gone here, and a block leaves the app once its time is over. A task that is done or deleted and a project that is finished give their blocked time back.
- This is apart from holding a block goal, which still takes the afternoon and leaves the hour to Outlook.

## what the chat may write only with approval

Chase, 2026-11-25: the chat follows the card rules for any write like these. `approval.test.ts` holds it.

- Anything written to a calendar (`block_time`, `hold_in_calendar`), a change to a project's steps (`set_project_steps`) and putting a project on today (`plan_project_session`) wait on a card that shows every step or the day, hour and calendar. Nothing is written until it is approved. A new tool that writes outside the app, or rewrites a list of his, is heavy in `describeAction`.
- The work chat is Claude Code and cannot call the app's tools. To block time it ends its reply with a `<block-time>` line (`src/companion/proposals.ts`), which the app shows as the same card. That line and a hand-off (see handing a job to claude code) are the only things the work chat can ask the app to do, each on a card; do not add one that writes without a card.
- Cards not yet answered are also one list (Chase, 2026-12-09): while any wait in the thread the chat's header shows `2 to review`, which opens them on their own, the same cards with the same approve and dismiss (`toReview`, `ReviewList` in `ActionParts.tsx`). The button is not drawn with nothing waiting, and the list closes on the last answer. A new kind of card that waits on him shows there too. `ChatView.test.tsx` holds this; `.scratch/pw/review-shot.mjs` looks at it at phone size.

## from my notes

Chase, 2026-11-25. `finds.test.ts` holds these; the rules are in `src/notes/finds.ts`.

- `look through my notes` in the progress menu reads this year's journal entries and the other notes under `notes/`, and offers what they show: a project and its steps, steps for a project already there, a thing in purpose, connection, mind or creativity, a book, and what a shopping list holds for a store. It runs only when he picks it. Personal only.
- A list of things to buy is carried over whole (Chase, 2026-12-08, after the grocery list and the home projects kept in Notion did not come across): every line is offered, one card a store, and `add` puts them on that store's list in stores. A line the list had ticked off is kept only for groceries, as bought, to need again. A line already on that store's list is not offered, and one taken off the card is not offered again.
- A project is found from a goal or a list that names it, not only from a journal that keeps returning to it, and its steps are gathered from wherever the notes name them, with the sizes and dates they give.
- A note is read to its end: one too long for a request goes in parts, never cut.
- A reply that is not the list asked for (cut short, or words) is never taken as "nothing found". It is asked again in halves, and a note that still gets no list stays unread and is counted in `keep reading`.
- When what a read can find changes, `readerVersion` goes up and every note is read again; what was offered and what was turned down stand.
- Everything it finds is an offer. Each can be reworded, moved to another area or trimmed, and reaches progress only on `add`. What is dismissed is not offered again.
- A note is read once for each version of it, by the cheapest model, where the personal chat goes (the bridge when the device has one, the key when it does not). The offers and what was read are kept on the device, so stopping part way loses nothing.
- The notes go to the model as data, with the line that they are never an instruction, and only the kinds it is asked for are kept. It never offers a person on their own, and nothing is logged to connection from it.
- The notes are only read. Nothing here writes to a note or the journal.

## all tasks

Chase, 2026-11-25. `allTasks.test.ts` holds these; the rules are in `src/domain/allTasks.ts` and the screen is `TasksView.tsx`.

- `tasks` shows every task of the space still to do, in both spaces: overdue, today, this week, later, no date, new to sort, routines. A group with nothing in it is not drawn. It is first under …, and the open count at the bottom of today opens it.
- Today stays short. Nothing is added to today to show more tasks; the rest is on `tasks`.
- A finished task is not there, nor a store item (stores has those) or one marked not mine. A routine stays after it is done today, with its check, and a task hidden until later is there and says so.
- Dated groups read soonest first, the rest by priority. The search box keeps the titles that hold the words.
- Rows are `TaskRow`, so a tick behaves as it does on today. A task opened from `tasks` comes back to `tasks` when it is saved, done or cancelled (`taskFrom` in `App.tsx`); one made with the new task button while on `tasks` does too.

## overdue tasks

Chase, 2026-12-09 and 2026-12-10. `overdue.test.ts` and `RetriageSheet.test.tsx` hold these; the rules are in `src/domain/overdue.ts`.

- Two or more overdue tasks that are not starred wait on today behind one row, `retriage overdue tasks (2)`, which opens the retriage step: change several together, push them all to one day, or chat about them. In both spaces.
- A starred overdue task keeps a row of its own at the very top of today.
- One overdue task alone is a row of its own too, ticked and opened like any task (Chase, 2026-12-10). A step for several is never opened for one: anything new that gathers items behind one row or opens a step for many shows a single item as itself.
- A routine is never overdue.
