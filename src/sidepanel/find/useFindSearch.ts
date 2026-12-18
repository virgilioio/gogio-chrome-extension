import { useCallback, useEffect, useState } from 'react'
import { askWorker } from '@/lib/messages'
import type { FindCreateResponse, FindRunResponse } from '@/lib/find'
import type { LinkedinPerson } from '@/lib/api'

export type FindSeed =
  | { mode: 'prompt'; prompt: string }
  | { mode: 'similar'; candidate_id?: string; person?: LinkedinPerson; label: string }

export type FindState =
  | { phase: 'idle' }
  /** Gio is writing the search from the words or the person. */
  | { phase: 'creating'; label: string; seed: FindSeed }
  /** The search exists in Gio; it's running now. Open in Gio works from here on. */
  | { phase: 'running'; label: string; seed: FindSeed; project: FindCreateResponse }
  | { phase: 'done'; label: string; seed: FindSeed; project: FindCreateResponse; result: FindRunResponse }
  | { phase: 'error'; label: string; seed: FindSeed; project: FindCreateResponse | null; message: string }

// One search at a time for the whole panel: a search started from a profile
// is still there when you move to another tab, until you start another or
// clear it.
let state: FindState = { phase: 'idle' }
let run = 0
const listeners = new Set<() => void>()

function set(next: FindState) {
  state = next
  listeners.forEach((l) => l())
}

function labelOf(seed: FindSeed): string {
  return seed.mode === 'prompt' ? seed.prompt : seed.label
}

export async function startFind(seed: FindSeed) {
  const my = ++run
  const label = labelOf(seed)
  set({ phase: 'creating', label, seed })
  const body: Record<string, unknown> = seed.mode === 'prompt' ? { mode: 'prompt', prompt: seed.prompt } : { mode: 'similar', candidate_id: seed.candidate_id, person: seed.person }
  const created = await askWorker<FindCreateResponse>({ type: 'api', action: 'find_create', body })
  if (my !== run) return
  if (!created.ok) {
    set({ phase: 'error', label, seed, project: null, message: created.error })
    return
  }
  set({ phase: 'running', label, seed, project: created.data })
  const ran = await askWorker<FindRunResponse>({ type: 'api', action: 'find_run', body: { project_id: created.data.project_id } })
  if (my !== run) return
  if (!ran.ok) {
    set({ phase: 'error', label, seed, project: created.data, message: ran.error })
    return
  }
  set({ phase: 'done', label, seed, project: created.data, result: ran.data })
}

export function clearFind() {
  run++
  set({ phase: 'idle' })
}

export function useFindSearch() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  const retry = useCallback(() => {
    if (state.phase === 'error') void startFind(state.seed)
  }, [])
  return { state, start: startFind, clear: clearFind, retry }
}
