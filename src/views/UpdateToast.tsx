import { useEffect } from 'react'
import { dismissUpdateToast, useAppUpdate } from '../appUpdate'

/** While an update asked for by hand runs, `updating…` with a spinner. It stays until the page moves or the update fails. */
export function UpdatingNotice({ updating }: { updating: boolean }) {
  if (!updating) return null
  return <div className="toast update-toast is-updating" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /><span>updating…</span></div>
}

/** The answer to the update button. It goes on its own and takes no taps. */
export function UpdateToast() {
  const { toast, updating } = useAppUpdate()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => dismissUpdateToast(toast.id), 3000)
    return () => clearTimeout(timer)
  }, [toast])
  if (updating) return <UpdatingNotice updating />
  if (!toast) return null
  return <div className="toast update-toast" role="status" key={toast.id}><span>{toast.text}</span></div>
}
