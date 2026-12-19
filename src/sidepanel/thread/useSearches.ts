import { useEffect, useState } from 'react'
import { askWorker } from '@/lib/messages'
import type { SearchOption } from '@/lib/thread'

// The Find searches the "@" picker offers (2026-12-19). Gio makes new ones as it works,
// so the list is read again whenever the picker opens and the copy is over a minute old.
const FRESH_MS = 60_000
let cache: { at: number; searches: SearchOption[] } | null = null

export function useSearches(active: boolean) {
  const [searches, setSearches] = useState<SearchOption[] | null>(cache?.searches ?? null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!active || (cache && Date.now() - cache.at < FRESH_MS)) return
    let live = true
    void (async () => {
      const res = await askWorker<{ searches: SearchOption[] }>({ type: 'api', action: 'searches' })
      if (!live) return
      if (res.ok) {
        cache = { at: Date.now(), searches: res.data.searches }
        setSearches(res.data.searches)
        setError(null)
      } else setError(res.error)
    })()
    return () => {
      live = false
    }
  }, [active])
  return { searches, error }
}
