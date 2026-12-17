import { useCallback, useEffect, useRef, useState } from 'react'
import { askWorker } from '@/lib/messages'
import type { CandidateView, LinkedinPerson, LookupResponse } from '@/lib/api'
import { profileKey, type PageRead } from '@/lib/pageText'

export { profileKey }

export type ReadState =
  | { phase: 'reading' }
  | { phase: 'ready'; person: LinkedinPerson; sections: string[] }
  | { phase: 'error'; message: string }

export type LookupState =
  | { phase: 'looking' }
  | { phase: 'ready'; candidate: CandidateView | null }
  | { phase: 'error'; message: string }

interface Entry {
  read: ReadState
  lookup: LookupState
}

// One read per profile per panel session: switching tabs and back costs nothing.
const cache = new Map<string, Entry>()

/**
 * The person on the LinkedIn profile beside the panel, and whether Gio already
 * has them. Reading (the page -> Gio's model) and looking up (by the address)
 * run side by side; the lookup is repeated once the person is read, with their
 * name and email, in case the address alone didn't match.
 */
export function useProfile(tabId: number | null, url: string | null) {
  const key = profileKey(url)
  const [, bump] = useState(0)
  const rerender = useCallback(() => bump((n) => n + 1), [])
  const running = useRef<string | null>(null)

  const setEntry = useCallback(
    (k: string, patch: Partial<Entry>) => {
      const cur = cache.get(k) ?? { read: { phase: 'reading' }, lookup: { phase: 'looking' } }
      cache.set(k, { ...cur, ...patch })
      rerender()
    },
    [rerender],
  )

  const lookup = useCallback(
    async (k: string, person?: LinkedinPerson) => {
      const body: Record<string, unknown> = { linkedin_url: k }
      if (person) {
        body.name = person.name
        body.email = person.email
        body.company = person.current_company
      }
      const res = await askWorker<LookupResponse>({ type: 'api', action: 'lookup', body })
      if (!res.ok) {
        setEntry(k, { lookup: { phase: 'error', message: res.error } })
        return
      }
      setEntry(k, { lookup: { phase: 'ready', candidate: res.data.exists ? res.data.candidate : null } })
    },
    [setEntry],
  )

  const run = useCallback(
    async (k: string, tab: number) => {
      running.current = k
      setEntry(k, { read: { phase: 'reading' }, lookup: { phase: 'looking' } })
      void lookup(k)
      const page = await askWorker<PageRead>({ type: 'page.read', tabId: tab })
      if (running.current !== k) return
      if (!page.ok) {
        setEntry(k, { read: { phase: 'error', message: page.error } })
        return
      }
      const read = await askWorker<{ person: LinkedinPerson }>({
        type: 'api',
        action: 'read_profile',
        body: { url: page.data.url, title: page.data.title, text: page.data.text },
      })
      if (running.current !== k) return
      if (!read.ok) {
        setEntry(k, { read: { phase: 'error', message: read.error } })
        return
      }
      setEntry(k, { read: { phase: 'ready', person: read.data.person, sections: page.data.sections } })
      const cur = cache.get(k)
      if (cur?.lookup.phase === 'ready' && !cur.lookup.candidate) void lookup(k, read.data.person)
    },
    [lookup, setEntry],
  )

  useEffect(() => {
    if (!key || tabId == null) return
    if (cache.has(key)) return
    // LinkedIn renders after the URL changes: give the page a moment.
    const t = setTimeout(() => void run(key, tabId), 600)
    return () => clearTimeout(t)
  }, [key, tabId, run])

  const entry = key ? cache.get(key) ?? null : null

  /** Reads the page again (after a change, or a failure). */
  const reread = useCallback(() => {
    if (key && tabId != null) void run(key, tabId)
  }, [key, tabId, run])

  /** Puts a fresh candidate view in place (after Add, a résumé, contact details). */
  const setCandidate = useCallback(
    (candidate: CandidateView | null) => {
      if (key) setEntry(key, { lookup: { phase: 'ready', candidate } })
    },
    [key, setEntry],
  )

  /** Asks Gio again for the candidate as they are now (Gio Fit, enrichment). */
  const refreshCandidate = useCallback(async () => {
    if (!key) return
    const cur = cache.get(key)
    const id = cur?.lookup.phase === 'ready' ? cur.lookup.candidate?.id : null
    if (!id) return
    const res = await askWorker<LookupResponse>({ type: 'api', action: 'lookup', body: { candidate_id: id } })
    if (res.ok && res.data.exists) setEntry(key, { lookup: { phase: 'ready', candidate: res.data.candidate } })
  }, [key, setEntry])

  return { key, entry, reread, setCandidate, refreshCandidate }
}
