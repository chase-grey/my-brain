import { useEffect, useRef, useState } from 'react'
import { canRecord, loadRecordings, onRecordings, writeDownRecordings, type Recording } from './recordings'

/**
 * The recordings still waiting to be written down for one place: the chat, or a note. They are tried when the place
 * opens, when the connection comes back and when the app comes back to the front, and each one's words go to `land`.
 */
export function useRecordings(where: string | undefined, land: (text: string) => void): Recording[] {
  const read = () => where ? loadRecordings().filter((item) => item.where === where) : []
  const [recordings, setRecordings] = useState(read)
  const landRef = useRef(land)
  landRef.current = land
  useEffect(() => {
    setRecordings(read())
    if (!where) return
    const write = () => {
      if (canRecord() && document.visibilityState === 'visible') void writeDownRecordings(where, (text) => landRef.current(text))
    }
    // A recording just kept is tried at once: the recognizer on the phone itself may read what it could not hear live.
    const stop = onRecordings(() => {
      setRecordings(read())
      write()
    })
    write()
    window.addEventListener('online', write)
    document.addEventListener('visibilitychange', write)
    return () => {
      stop()
      window.removeEventListener('online', write)
      document.removeEventListener('visibilitychange', write)
    }
  }, [where])
  return recordings
}
