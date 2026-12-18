import { useCallback, useEffect, useState } from 'react'
import { askWorker } from '@/lib/messages'
import { type AgentResponse, type RunView, type ThreadListResponse, type ThreadSummary } from '@/lib/thread'

export interface ThreadState {
  /** The conversation on screen, or none yet. */
  thread: RunView | null
  /** A call is in flight: Gio is working or a message is on its way. */
  busy: boolean
  /** The first message of a new conversation, sent and not yet answered. */
  starting: { text: string; jobs: Array<{ id: string; title: string; job_code: string | null }> } | null
  /** Lost touch with Gio: the words, and Retry carries on. */
  error: string | null
  recent: ThreadSummary[] | null
  recentError: string | null
}

// One conversation per panel, whatever page it sits beside. It stays on
// screen across tabs until you start a new one or open another.
let state: ThreadState = { thread: null, busy: false, starting: null, error: null, recent: null, recentError: null }
let seq = 0
let resumed = false
const listeners = new Set<() => void>()

function set(patch: Partial<ThreadState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

/** Keeps calling step while the server says continue, until Gio waits or the turn ends. */
async function drive(first: AgentResponse, my: number) {
  let res: AgentResponse = first
  while (res.continue && my === seq) {
    set({ thread: res.run, busy: true, starting: null, error: null })
    const next = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: res.run.id } })
    if (my !== seq) return
    if (!next.ok) {
      if (next.code === 'BUSY') {
        // Another call of ours still holds the thread: look again in a moment.
        await new Promise((r) => setTimeout(r, 2500))
        const got = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: res.run.id } })
        if (my !== seq) return
        if (got.ok) {
          res = { run: got.data.run, continue: got.data.run.status === 'running' }
          continue
        }
      }
      set({ thread: res.run, busy: false, error: next.error })
      return
    }
    res = next.data
  }
  if (my === seq) set({ thread: res.run, busy: false, starting: null, error: null })
}

/** A message: starts a conversation or continues the one on screen. */
export async function sendMessage(text: string, context: Record<string, unknown>, jobs: Array<{ id: string; title: string; job_code: string | null }>) {
  const my = ++seq
  const current = state.thread
  // A conversation goes on after Gio replied, stopped or failed; only one that never started is replaced.
  const continuing = !!current?.id
  const jobIds = jobs.map((j) => j.id)
  if (continuing && current) {
    // The message shows at once; the server's turn replaces it.
    const n = current.turns.length + 1
    set({
      thread: { ...current, status: 'running', pending: null, turns: [...current.turns, { n, text, jobs, at: new Date().toISOString(), reply: null }] },
      busy: true,
      error: null,
    })
    const res = await askWorker<AgentResponse>({ type: 'agent', action: 'message', body: { run_id: current.id, text, context, jobs: jobIds } })
    if (my !== seq) return
    if (!res.ok) {
      if (res.code === 'THREAD_FULL' || res.code === 'NOT_FOUND') {
        // The conversation can't go on: start a new one with the same message.
        set({ thread: current, busy: false })
        return startThread(text, context, jobs, my)
      }
      set({ thread: current, busy: false, error: res.error })
      return
    }
    await drive(res.data, my)
    return
  }
  await startThread(text, context, jobs, my)
}

async function startThread(text: string, context: Record<string, unknown>, jobs: Array<{ id: string; title: string; job_code: string | null }>, my: number) {
  set({ thread: null, starting: { text, jobs }, busy: true, error: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'start', body: { message: text, context, jobs: jobs.map((j) => j.id) } })
  if (my !== seq) return
  if (!res.ok) {
    set({
      starting: null,
      busy: false,
      thread: {
        id: '',
        title: text,
        goal: text,
        status: 'failed',
        turns: [{ n: 1, text, jobs, at: new Date().toISOString(), reply: null }],
        steps: [],
        pending: null,
        report: null,
        error: res.error,
        usage: { turns: 0, tokens: 0, adds: 0, lookups: 0 },
        created_at: new Date().toISOString(),
        updated_at: null,
        finished_at: null,
      },
    })
    return
  }
  await drive(res.data, my)
}

/** Yes or No to the question Gio is waiting on. */
export async function answerQuestion(yes: boolean, text: string | null) {
  const run = state.thread
  if (!run || !run.pending || state.busy) return
  const my = ++seq
  const pending = run.pending
  set({
    thread: { ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: 'answered', detail: yes ? 'Yes' : 'No' } : s)) },
    busy: true,
    error: null,
  })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes, text } } })
  if (my !== seq) return
  if (!res.ok) {
    set({ thread: run, busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

export async function stopThread() {
  const run = state.thread
  if (!run?.id) return
  const my = ++seq
  set({ thread: { ...run, status: 'stopped', pending: null }, busy: true })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'stop', body: { run_id: run.id } })
  if (my !== seq) return
  set({ thread: res.ok ? res.data.run : { ...run, status: 'stopped', pending: null }, busy: false })
}

/** Carries on after a lost call (Retry). */
export async function retryThread() {
  const run = state.thread
  if (!run?.id) return
  const my = ++seq
  set({ busy: true, error: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: run.status === 'running' ? 'step' : 'get', body: { run_id: run.id } })
  if (my !== seq) return
  if (!res.ok) {
    set({ busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

/** Tells Gio something the panel did on its own (a list saved), for the next turn. */
export async function noteToThread(text: string) {
  const run = state.thread
  if (!run?.id) return
  await askWorker({ type: 'agent', action: 'note', body: { run_id: run.id, text } })
}

/** Puts a saved list's picks and counts on the card without a round trip. */
export function patchThread(fn: (run: RunView) => RunView) {
  if (state.thread) set({ thread: fn(state.thread) })
}

export function newThread() {
  seq++
  set({ thread: null, busy: false, starting: null, error: null })
}

/** Opens a conversation from the recent list. */
export async function openThread(id: string) {
  const my = ++seq
  set({ busy: true, error: null, starting: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: id } })
  if (my !== seq) return
  if (!res.ok) {
    set({ busy: false, error: res.error })
    return
  }
  if (res.data.run.status === 'running') await drive({ run: res.data.run, continue: true }, my)
  else set({ thread: res.data.run, busy: false })
}

export async function loadRecent() {
  const res = await askWorker<ThreadListResponse>({ type: 'agent', action: 'list' })
  if (res.ok) set({ recent: res.data.threads, recentError: null })
  else set({ recentError: res.error })
}

/** On the panel's first open: today's latest conversation comes back. */
async function resumeLatest() {
  if (resumed) return
  resumed = true
  const my = ++seq
  const res = await askWorker<ThreadListResponse>({ type: 'agent', action: 'list' })
  if (my !== seq || !res.ok) return
  set({ recent: res.data.threads })
  const today = new Date().toDateString()
  const latest = res.data.threads.find((t) => new Date(t.updated_at ?? t.created_at).toDateString() === today)
  if (!latest) return
  await openThread(latest.id)
}

export function useThread() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    listeners.add(l)
    void resumeLatest()
    return () => {
      listeners.delete(l)
    }
  }, [])
  const send = useCallback(sendMessage, [])
  return { state, send, answer: answerQuestion, stop: stopThread, retry: retryThread, note: noteToThread, patch: patchThread, fresh: newThread, open: openThread, loadRecent }
}
