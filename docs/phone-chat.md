# work chat on the phone

Chase, 2026-12-08: chat to the work ai and brain dump from the phone, and have the notes and requests
brought over to the work pc. A different chat from the one at the desk is fine.

## the road

The phone cannot reach the bridge, and work words may go only to Claude Code on the work pc. So the
phone's work chat does not talk to a model at all. It leaves each message as a file on **work
OneDrive**, the same company road Transcribe's `send transcript` uses, and the bridge answers it.

```
phone work chat ──► work OneDrive  Apps/my brain work/relay/in/<time>_<id>.json
                                        │  (OneDrive sync)
                    work pc bridge ◄────┘  answers with the same Claude Code as the chat at the desk
                                        │
phone work chat ◄── work OneDrive  Apps/my brain work/relay/out/<same name>
```

- The answer comes when the pc gets to it: about a quarter of a minute for a plain question with the
  pc on and the bridge running, the next morning otherwise. The bridge looks for a new message every
  two seconds, and the phone looks for the answer every two seconds for the first two minutes after
  a message is sent, every eight after. Nothing on the phone waits on it. A message shows `waiting for the
  work pc`, more can be typed behind it, and answers land under the message they answer.
- The bridge keeps a Claude Code started and waiting (`work/bridge/claude-warm.ps1`), so an answer does not
  wait for one to start. The phone sends the chat's rules and the plan as it is now apart, since the
  waiting process was started with the rules before the message was typed.
- A thread on the phone is one Claude Code session on the pc, with the vault and the work tools.
  What is asked is done there.
- **Brought over.** `past chats` at the desk lists the phone's threads with the ones typed there, and
  opening one carries on the same session. `open in session runner` works on it too.
- **Brain dumps.** A message that opens with `journal` (alone on its line, or then a dash, colon,
  comma or full stop) is added to that day's work journal under the time it was typed, and is not
  sent to claude. It is the rule a Transcribe recording titled `journal` already follows.
- Typed only, as all of work is. Files are not carried; a task or note added to a message goes as
  its text.
- Leaving: a message and its answer are deleted from OneDrive a week after they were written. A
  message with no answer after a week stops waiting and says so. The pc keeps the newest 50 phone
  threads, 40 turns each; deleting one in `past chats` at the desk takes it off that list.

## what the chat cannot do itself

The chat on the pc has the vault and no shell, browser or web. Asked for something that needs one (a ticket filed,
a command run), it hands the job to Claude Code on the pc (AGENTS.md, handing a job to claude code):

- The reply ends with the task, and the phone shows it as a card: the job's name, the whole prompt, `approve` and
  `dismiss`. The card waits through the app being closed.
- `approve` leaves a signed message in `relay/in` that carries the task (`handOff`). The bridge does not give it to
  the chat: it starts a Claude Code session of its own, headless, and the message waits.
- When the session ends, what it came to is written to `relay/out` under that message's name and lands in the thread.
  The pc's ledger of the thread gets the same line, and `99 System/hand-offs/` in the vault a note of it.

## looking in on the sessions

`sessions` in the work space lists the Claude Code sessions open in Session Runner on the pc (AGENTS.md, sessions): which are waiting on him, working or done, what each was last asked and what it last said. It is read only.

- The phone leaves a signed message that carries `sessions` in `relay/in`, named `<time>_sessions-<id>.json`. The bridge does not start claude for it: it asks Session Runner for its sessions, reads the end of each one's transcript for its last words, and leaves the list in `relay/out` under the same name.
- It is checked like any message: signed by an approved phone, under its own name, not over a week old, not answered before.
- The ask and the list are deleted from OneDrive ten minutes after they were written.
- At the desk the app asks the bridge itself, `GET /work/sessions`.

## the sign-in

The phone needs to write to work OneDrive. It signs in the way the Transcribe app does (Chase,
2026-12-08: "just use how mark's app works"): with a code. `connect work onedrive` asks microsoft
for a code and shows it; `copy and open microsoft` opens the page where it is typed, signed in as
the work account; the chat waits and opens when that is done.

- The registration is the one the company already approved for its own office tools, the one
  Transcribe uses, so nothing is registered and nothing new is consented to. Its id and the
  directory's are `VITE_WORK_MICROSOFT_CLIENT_ID` and `VITE_WORK_MICROSOFT_TENANT`. A build without
  both shows `only on the work pc`.
- It is asked for `Files.ReadWrite` and nothing else, the one permission Transcribe found that
  registration gives without an administrator. That is the whole of OneDrive's files, so the
  narrowing is in the code: `WorkRelayFiles` builds every address and only for a file in
  `Apps/my brain work/relay/in` or `relay/out`.
- Phone app only. Microsoft answers a code sign-in to a program, not to a page, so the requests go
  through the android shell (`CapacitorHttp`, already in the apk) and a browser is not offered it.
- What microsoft hands back to stay signed in is kept sealed: encrypted with a key the webview
  holds and will not give out. The company's policy ends a sign-in now and then; the chat then
  shows `connect work onedrive` again.
- The steps and microsoft's error codes go to the sign-in log (`work code asked`, `work signed
  in`, `work token failed`), never a code or a token.
- The bridge looks in `OneDrive - Epic\Apps\my brain work
elay`; `GET /chat/status` says whether
  it has found the folder (`phone.found`).

## who may ask

Work OneDrive is not proof of who wrote a file: anything that can write there could leave one in `relay/in`. So the
pc answers only a phone it has let in.

- The phone makes a key the first time the work chat is used away from the pc. The private half cannot be read out
  of the app; the public half is left as `relay/in/pair_<key>.json`.
- The phone shows `approve on the work pc · 048 213`. The work chat at the desk shows `phone · 048 213 · approve ·
  dismiss`. The six digits come from the key itself, and approving there is the only way a key is taken. Two keys
  that come to the same digits are both left out.
- Every message is its words as one string and the signature over them. What is typed before the phone is approved
  waits, and is answered once it is.
- The pc refuses a message with no signature, one that was changed, one copied under another name, one over a week
  old, and one it has already answered (`%LOCALAPPDATA%\my-brain\phone-seen.json`). The approved keys are in
  `phone-keys.json` beside it; deleting a line there turns that phone away, and it asks again.
- The rules a thread is started with are the pc's: the ones the chat at the desk last started a thread with. The
  phone sends only the plan as it is now, which is handed over as something to read.
- The answers are not signed. Someone who can write to the folder could put words under a message on the phone; they
  cannot make the pc do anything.

## where it lives

- `src/companion/phoneRelay.ts`: the files, waiting, collecting answers. `phoneRelay.test.ts`.
- `src/companion/relaySigning.ts`: the phone's key, signing, asking to be let in. `relaySigning.test.ts`.
- `src/data/workMicrosoftAuth.ts`: the work sign-in and the relay folder. `workMicrosoftAuth.test.ts`.
- `ChatView.tsx`: with no bridge and work OneDrive connected, the work chat sends through the relay.
- `src/companion/handOff.ts`: the hand-off rule, the card, what approving sends. `handOff.test.ts`.
- `work/bridge/work-handoff.ps1`: the session a hand-off starts and what it came to. `POST /work/handoffs`,
  `GET /work/handoffs/{id}` for the desk.
- `src/companion/workSessions.ts`, `src/views/SessionsView.tsx`: the sessions screen, asking and reading the list. `workSessions.test.ts`.
- `work/bridge/work-sessions.ps1`: the list of sessions and each one's last words. `GET /work/sessions`.
- `work/bridge/phone-relay.ps1`: answering, the journal rule, the thread ledger
  (`%LOCALAPPDATA%\my-brain\phone-threads.json`). `GET /chat/phone`, `DELETE /chat/phone/{id}`.
