import { registerPlugin } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { aboutThisDevice, deviceLog } from '../deviceLog'
import { isNativeApp } from '../native/platform'
import { mergeLogs, signInLog } from '../signInLog'
import { Sheet } from '../ui'

/** The android shell's side of a sign-in: where the webview went and what failed to load (ReturnPlugin.java). */
const Return = registerPlugin<{ log(): Promise<{ lines: string }> }>('Return')

function LogSheet({ label, lines, link = false }: { label: string; lines: (shell: string) => string; link?: boolean }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [shell, setShell] = useState('')

  useEffect(() => {
    if (!open || !isNativeApp()) return
    // An apk from before the shell kept a log has nothing to give.
    void Return.log().then((kept) => setShell(kept.lines), () => setShell(''))
  }, [open])

  const text = open ? `${aboutThisDevice()}
${lines(shell) || 'nothing yet'}` : ''

  function copy(): void {
    void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))
  }

  const sheet = open && <Sheet title={label} onClose={() => setOpen(false)}>
    <div className="actions row-actions">
      <button className="primary" type="button" onClick={copy}>{copied ? 'copied' : 'copy'}</button>
      <button className="plain" type="button" onClick={() => setOpen(false)}>close</button>
    </div>
    <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.75rem', userSelect: 'text', margin: 0 }}>{text}</pre>
  </Sheet>

  return <>
    <button className={link ? 'link' : 'plain'} type="button" onClick={() => { setCopied(false); setOpen(true) }}>{label}</button>
    {/* A link sits in a line of words, which cannot hold a sheet. */}
    {link && sheet ? createPortal(sheet, document.body) : sheet}
  </>
}

/** The sign-in log (src/signInLog.ts), to read or copy when connecting microsoft fails. A `link` sits in a line of words. */
export function SignInLog({ link }: { link?: boolean }) {
  return <LogSheet label="sign-in log" link={link} lines={(shell) => mergeLogs(signInLog(), shell)} />
}

/** Everything this device wrote down (src/deviceLog.ts), sign-ins among it, newest first, to read or copy. */
export function DeviceLog() {
  return <LogSheet label="device log" lines={(shell) => mergeLogs(`${deviceLog()}\n${signInLog()}`, shell).split('\n').reverse().join('\n')} />
}
