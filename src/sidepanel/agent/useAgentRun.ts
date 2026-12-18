import { useCallback, useEffect, useState } from 'react'
import { askWorker } from '@/lib/messages'
import { unfinished, type AgentListResponse, type AgentResponse, type RunView } from '@/lib/agent'

export type AgentState =
  | { phase: 'idle' }
  /** Gio is starting: the run has no id yet. */
  | { phase: 'starting'; goal: string }
  | { phase: 'run'; run: RunView; busy: boolean; error: string | null }

// One run at a time for the whole panel: it stays on screen when you move
// to another tab, until it ends and you clear it or start another.
let state: AgentState = { phase: 'idle' }
let seq = 0
let resumed = false
const listeners = new Set<() => void>()

function set(next: AgentState) {
  state = next
  listeners.forEach((l) => l())
}

function show(run: RunView, busy: boolean, error: string | null = null) {
  set({ phase: 'run', run, busy, error })
}

/** Keeps calling step while the server says continue, until the run waits or ends. */
async function drive(first: AgentResponse, my: number) {
  let res: AgentResponse = first
  while (res.continue && my === seq) {
    show(res.run, true)
    const next = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: res.run.id } })
    if (my !== seq) return
    if (!next.ok) {
      if (next.code === 'BUSY') {
        // Another call of ours still holds the run: look again in a moment.
        await new Promise((r) => setTimeout(r, 2500))
        const got = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: res.run.id } })
        if (my !== seq) return
        if (got.ok) {
          res = { run: got.data.run, continue: got.data.run.status === 'running' }
          continue
        }
      }
      show(res.run, false, next.error)
      return
    }
    res = next.data
  }
  if (my === seq) show(res.run, false)
}

export async function startRun(goal: string, context: Record<string, unknown>) {
  const my = ++seq
  set({ phase: 'starting', goal })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'start', body: { goal, context } })
  if (my !== seq) return
  if (!res.ok) {
    set({
      phase: 'run',
      run: { id: '', goal, status: 'failed', steps: [], pending: null, report: null, error: res.error, usage: { turns: 0, tokens: 0, adds: 0, lookups: 0 }, created_at: new Date().toISOString(), finished_at: null },
      busy: false,
      error: null,
    })
    return
  }
  await drive(res.data, my)
}

export async function answerRun(yes: boolean, text: string | null) {
  if (state.phase !== 'run' || !state.run.pending || state.busy) return
  const my = ++seq
  const run = state.run
  const pending = state.run.pending
  show({ ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: 'answered', detail: yes ? 'Yes' : 'No' } : s)) }, true)
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes, text } } })
  if (my !== seq) return
  if (!res.ok) {
    show(run, false, res.error)
    return
  }
  await drive(res.data, my)
}

export async function stopRun() {
  if (state.phase !== 'run' || !state.run.id) return
  const my = ++seq
  const run = state.run
  show({ ...run, status: 'stopped', pending: null }, true)
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'stop', body: { run_id: run.id } })
  if (my !== seq) return
  show(res.ok ? res.data.run : { ...run, status: 'stopped', pending: null }, false)
}

/** Carries on with the run on screen after a lost call (Retry). */
export async function resumeRun() {
  if (state.phase !== 'run' || !state.run.id) return
  const my = ++seq
  const run = state.run
  show(run, true)
  const res = await askWorker<AgentResponse>({ type: 'agent', action: run.status === 'running' ? 'step' : 'get', body: { run_id: run.id } })
  if (my !== seq) return
  if (!res.ok) {
    show(run, false, res.error)
    return
  }
  await drive(res.data, my)
}

export function clearRun() {
  seq++
  set({ phase: 'idle' })
}

/** On the panel's first open: a run from today that is still going comes back. */
async function resumeUnfinished() {
  if (resumed) return
  resumed = true
  const my = ++seq
  const res = await askWorker<AgentListResponse>({ type: 'agent', action: 'list' })
  if (my !== seq || !res.ok) return
  const run = unfinished(res.data.runs)
  if (!run) return
  if (run.status === 'running') {
    show(run, true)
    const step = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id } })
    if (my !== seq) return
    if (step.ok) await drive(step.data, my)
    else show(run, false, step.error)
  } else {
    show(run, false)
  }
}

export function useAgentRun() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    listeners.add(l)
    void resumeUnfinished()
    return () => {
      listeners.delete(l)
    }
  }, [])
  const start = useCallback(startRun, [])
  return { state, start, answer: answerRun, stop: stopRun, resume: resumeRun, clear: clearRun }
}
