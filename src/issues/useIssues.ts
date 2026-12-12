import { useCallback, useEffect, useMemo, useState } from 'react'
import { GitHubIssues, type IssueStore, type TrackedIssue } from './issues'

export type IssuesState = { store?: IssueStore; issues?: TrackedIssue[]; error?: string; reload(): Promise<void> }

function cleanToken(token: string): string {
  return token.replace(/\s+/g, '')
}

/** The filed issues for settings: read when the card opens and again after anything is done to one. */
export function useIssues(token: string): IssuesState {
  const clean = cleanToken(token)
  const store = useMemo(() => clean ? new GitHubIssues(clean) : undefined, [clean])
  const [issues, setIssues] = useState<TrackedIssue[]>()
  const [error, setError] = useState<string>()

  const reload = useCallback(async () => {
    if (!store) return
    try {
      setIssues(await store.list())
      setError(undefined)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'could not read the issues')
    }
  }, [store])

  useEffect(() => {
    setIssues(undefined)
    setError(undefined)
    if (!store) return
    // A token is pasted, but one typed by hand should not be tried a letter at a time.
    const timer = setTimeout(() => void reload(), 600)
    return () => clearTimeout(timer)
  }, [store, reload])

  return { store, issues, error, reload }
}
