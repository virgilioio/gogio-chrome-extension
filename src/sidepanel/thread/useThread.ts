import { useCallback, useEffect, useState } from 'react'
import { askWorker, BROWSER_PROGRESS, BROWSER_USER_STOP, type BrowserRunResponse } from '@/lib/messages'
import { showToast } from '@/ui/Toast'
import { QUEUE_FULL_TEXT, QUEUE_MAX, QUEUE_STORE, queueAdd, queueAfterTaken, queueMove, queuePayload, queuedTurns, type QueuedItem, answerWord, isEnded, resumeOnOpen, type AgentResponse, type RejectAnswer, type RunView, type ThreadListResponse, type ThreadSummary, type TurnJob, tagIds } from '@/lib/thread'

export interface ThreadState {
  /** The conversation on screen, or none yet. */
  thread: RunView | null
  /** A call is in flight: Gio is working or a message is on its way. */
  busy: boolean
  /** The first message of a new conversation, sent and not yet answered. */
  starting: { text: string; jobs: TurnJob[] } | null
  /** Lost touch with Gio: the words, and Retry carries on. */
  error: string | null
  recent: ThreadSummary[] | null
  recentError: string | null
  /** What the extension is doing in Gio's working tab right now, under the running step. */
  progress: { callId: string | null; text: string } | null
  /** Messages written while Gio works, oldest first (1.4.1). */
  queue: QueuedItem[]
}

// One conversation per panel, whatever page it sits beside. It stays on
// screen across tabs until you start a new one or open another.
let state: ThreadState = { thread: null, busy: false, starting: null, error: null, recent: null, recentError: null, progress: null, queue: [] }
/** The conversation the queue on screen belongs to: '' while a new one starts. */
let queueRun: string | null = null
let seq = 0
let resumed = false
let listening = false
const listeners = new Set<() => void>()

function set(patch: Partial<ThreadState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

// ---------- the queue (1.4.1, 2026-12-22) ----------

function sessionStore(): chrome.storage.StorageArea | null {
  return typeof chrome !== 'undefined' && chrome.storage?.session ? chrome.storage.session : null
}

async function storedQueues(): Promise<Record<string, QueuedItem[]>> {
  const store = sessionStore()
  if (!store) return {}
  try {
    const got = await store.get(QUEUE_STORE)
    return (got[QUEUE_STORE] as Record<string, QueuedItem[]> | undefined) ?? {}
  } catch {
    return {}
  }
}

// Writes go one after another, so a quick Remove after Enter never loses to an older write.
let storing: Promise<void> = Promise.resolve()

function storeQueue(runId: string, items: QueuedItem[]): Promise<void> {
  const store = sessionStore()
  if (!store || !runId) return storing
  storing = storing.then(async () => {
    const all = await storedQueues()
    if (items.length) all[runId] = items
    else delete all[runId]
    try {
      await store.set({ [QUEUE_STORE]: all })
    } catch {
      // The queue still works for as long as the panel is open.
    }
  })
  return storing
}

function setQueue(items: QueuedItem[]) {
  set({ queue: items })
  if (queueRun) void storeQueue(queueRun, items)
}

/** The queue follows the conversation on screen: one that just started keeps what was written meanwhile. */
async function adoptQueue(runId: string) {
  if (queueRun === runId) return
  if (queueRun === '') {
    queueRun = runId
    if (state.queue.length) void storeQueue(runId, state.queue)
    return
  }
  queueRun = runId
  const stored = (await storedQueues())[runId] ?? []
  // Anything queued while this loaded is newer: it stays, after what was kept.
  if (queueRun === runId) setQueue([...stored.filter((q) => !state.queue.some((f) => f.id === q.id)), ...state.queue])
}

function takeFromQueue(sentIds: string[], taken: number) {
  if (taken > 0) setQueue(queueAfterTaken(state.queue, sentIds, taken))
}

/** Enter while Gio works: the message waits for Gio's next step. */
export function queueMessage(text: string, context: Record<string, unknown>, jobs: TurnJob[]) {
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `q_${Date.now()}_${Math.random().toString(36).slice(2)}`
  const next = queueAdd(state.queue, { id, text, jobs, at: new Date().toISOString(), context })
  if (!next) {
    showToast({ text: QUEUE_FULL_TEXT })
    return
  }
  if (queueRun === null) queueRun = state.thread?.id || ''
  setQueue(next)
  // Gio stopped or finished while you wrote: it goes now.
  if (queueMove(state.thread, state.busy) === 'message') void sendQueued()
}

export function unqueue(id: string) {
  setQueue(state.queue.filter((q) => q.id !== id))
}

/** Edit: the message goes back into the box, out of the queue. */
export function takeBackQueued(id: string): QueuedItem | null {
  const item = state.queue.find((q) => q.id === id) ?? null
  if (item) unqueue(id)
  return item
}

/** Sends what's queued as your next message: once Gio stopped or finished, or Send now while a card waits. */
export async function sendQueued() {
  const items = state.queue.slice(0, QUEUE_MAX)
  if (!items.length || !state.thread?.id) return
  const [first, ...rest] = items
  await sendMessage(first.text, items[items.length - 1].context, first.jobs, rest, items.map((q) => q.id))
}

/** The worker's live line while it works in the tab. */
function listenToWorker() {
  if (listening || typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return
  listening = true
  chrome.runtime.onMessage.addListener((message: { type?: string; runId?: string; callId?: string | null; text?: string | null }) => {
    if (!message) return
    // Stop on the page's brow stops the conversation as the panel's Stop does.
    if (message.type === BROWSER_USER_STOP) {
      if (state.thread && !isEnded(state.thread.status)) void stopThread()
      return
    }
    if (message.type !== BROWSER_PROGRESS) return
    if (state.thread && message.runId === state.thread.id) set({ progress: message.text ? { callId: message.callId ?? null, text: message.text } : null })
  })
}

/** The frame and cursor leave the page once Gio is done or waits for you. */
function settle(run: RunView) {
  if (isEnded(run.status) || run.status === 'waiting') void askWorker({ type: 'browser.idle' })
}

/**
 * Keeps calling step while the server says continue, until Gio waits or the
 * turn ends. Browser steps the server hands back are run in Gio's working
 * tab and their results sent in; then the loop goes on.
 */
async function drive(first: AgentResponse, my: number) {
  let res: AgentResponse = first
  for (;;) {
    if (my !== seq) return
    const browser = res.run.pending?.kind === 'browser' && res.run.status === 'running' ? res.run.pending : null
    if (!res.continue && !browser) break
    set({ thread: res.run, busy: true, starting: null, error: null })
    await adoptQueue(res.run.id)
    // Messages written meanwhile go in at this break (the server takes them only between steps),
    // read just before the call goes, so one written during a page step makes that step.
    let sending: QueuedItem[] = []
    const queuedNow = () => {
      sending = queueMove(res.run, true) === 'step' ? state.queue.slice(0, QUEUE_MAX) : []
      return sending.length ? { queued: queuePayload(sending) } : {}
    }
    let next
    if (browser) {
      const ran = await askWorker<BrowserRunResponse>({ type: 'browser.run', runId: res.run.id, calls: browser.calls })
      if (my !== seq) return
      set({ progress: null })
      const results = ran.ok ? ran.data.results : browser.calls.map((c) => ({ id: c.id, ok: false, page: null, error: ran.ok ? '' : ran.error, code: 'EXTENSION', note: null }))
      next = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: res.run.id, browser_results: results, ...queuedNow() } })
    } else {
      next = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: res.run.id, ...queuedNow() } })
    }
    if (next.ok && sending.length) takeFromQueue(sending.map((q) => q.id), next.data.queued_taken ?? 0)
    if (my !== seq) return
    if (!next.ok) {
      if (next.code === 'BUSY') {
        // Another call of ours still holds the thread: look again in a moment.
        await new Promise((r) => setTimeout(r, 2500))
        const got = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: res.run.id } })
        if (my !== seq) return
        if (got.ok) {
          res = { run: got.data.run, continue: got.data.run.status === 'running' && !got.data.run.pending }
          continue
        }
      }
      if (next.code === 'NOT_WAITING' && browser) {
        // The steps were answered meanwhile (another panel, a message): read where the thread is now.
        const got = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: res.run.id } })
        if (my !== seq) return
        if (got.ok) {
          res = { run: got.data.run, continue: got.data.run.status === 'running' && !got.data.run.pending }
          continue
        }
      }
      set({ thread: res.run, busy: false, error: next.error, progress: null })
      return
    }
    res = next.data
  }
  if (my === seq) {
    set({ thread: res.run, busy: false, starting: null, error: null, progress: null })
    settle(res.run)
    await adoptQueue(res.run.id)
    // Gio finished or stopped with messages still queued: they go now, as your next message.
    if (state.queue.length && queueMove(res.run, false) === 'message') void sendQueued()
  }
}

/** A message: starts a conversation or continues the one on screen. */
export async function sendMessage(text: string, context: Record<string, unknown>, jobs: TurnJob[], extra: QueuedItem[] = [], queuedIds: string[] = []) {
  const my = ++seq
  const current = state.thread
  // A conversation goes on after Gio replied, stopped or failed; only one that never started is replaced.
  const continuing = !!current?.id
  const { jobIds, searchIds } = tagIds(jobs)
  if (continuing && current) {
    if (current.pending?.kind === 'browser') void askWorker({ type: 'browser.stop' })
    // Sent from the queue: those messages leave it now and come back if this fails.
    const fromQueue = state.queue.filter((q) => queuedIds.includes(q.id))
    if (fromQueue.length) setQueue(state.queue.filter((q) => !fromQueue.some((f) => f.id === q.id)))
    // The message shows at once; the server's turn replaces it.
    const n = current.turns.length + 1
    set({
      thread: { ...current, status: 'running', pending: null, turns: queuedTurns([...current.turns, { n, text, jobs, at: new Date().toISOString(), reply: null }], extra) },
      busy: true,
      error: null,
      progress: null,
    })
    const body = { run_id: current.id, text, context, jobs: jobIds, searches: searchIds, ...(extra.length ? { queued: queuePayload(extra) } : {}) }
    let res = await askWorker<AgentResponse>({ type: 'agent', action: 'message', body })
    // Right after Stop, Gio may still be finishing its last step: wait for it (up to two minutes).
    for (let tries = 0; !res.ok && res.code === 'BUSY' && tries < 48; tries++) {
      await new Promise((r) => setTimeout(r, 2500))
      if (my !== seq) return
      res = await askWorker<AgentResponse>({ type: 'agent', action: 'message', body })
    }
    if (my !== seq) return
    if (res.ok && extra.length) {
      // Anything the server couldn't take (a full conversation) stays queued.
      const left = extra.slice(res.data.queued_taken ?? 0)
      if (left.length) setQueue([...left, ...state.queue])
    }
    if (!res.ok && fromQueue.length) setQueue([...(res.code === 'THREAD_FULL' || res.code === 'NOT_FOUND' ? fromQueue.slice(1) : fromQueue), ...state.queue])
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

async function startThread(text: string, context: Record<string, unknown>, jobs: TurnJob[], my: number) {
  set({ thread: null, starting: { text, jobs }, busy: true, error: null, progress: null })
  const { jobIds, searchIds } = tagIds(jobs)
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'start', body: { message: text, context, jobs: jobIds, searches: searchIds } })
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
export async function answerQuestion(yes: boolean, text: string | null, choice: number | null = null) {
  const run = state.thread
  if (!run || !run.pending || run.pending.kind !== 'ask' || state.busy) return
  const my = ++seq
  const pending = run.pending
  set({
    thread: { ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: 'answered', detail: answerWord(pending, yes, choice) } : s)) },
    busy: true,
    error: null,
  })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes, text, choice } } })
  if (my !== seq) return
  if (!res.ok) {
    set({ thread: run, busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

/** Send (with the text as you left it) or Skip on the draft card. */
export async function answerSend(send: boolean, text: string | null) {
  const run = state.thread
  if (!run || !run.pending || run.pending.kind !== 'send' || state.busy) return
  const my = ++seq
  const pending = run.pending
  set({
    thread: { ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: send ? 'running' : 'answered', detail: send ? 'Sending' : 'Skipped' } : s)) },
    busy: true,
    error: null,
  })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes: send, text: send ? text : null } } })
  if (my !== seq) return
  if (!res.ok) {
    set({ thread: run, busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

/** Reject (with who, why and the email as you left the card) or Skip. */
export async function answerReject(yes: boolean, answer: RejectAnswer | null) {
  const run = state.thread
  if (!run || !run.pending || run.pending.kind !== 'reject' || state.busy) return
  const my = ++seq
  const pending = run.pending
  set({
    thread: { ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: yes ? 'running' : 'answered', detail: yes ? 'Rejecting' : 'Skipped' } : s)) },
    busy: true,
    error: null,
  })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes, ...(yes && answer ? { reject: answer } : {}) } } })
  if (my !== seq) return
  if (!res.ok) {
    set({ thread: run, busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

/** Use these on the criteria card (1.5.0): the lines as you left them. */
export async function answerCriteria(answer: { items: Array<{ key: string; body: string; level: 'must' | 'prefer'; on: boolean; removed: boolean }> }) {
  const run = state.thread
  if (!run || !run.pending || run.pending.kind !== 'criteria' || state.busy) return
  const my = ++seq
  const pending = run.pending
  set({
    thread: { ...run, status: 'running', pending: null, steps: run.steps.map((s) => (s.id === pending.id ? { ...s, state: 'running', detail: 'Saving the criteria' } : s)) },
    busy: true,
    error: null,
  })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'step', body: { run_id: run.id, answer: { id: pending.id, yes: true, criteria: answer } } })
  if (my !== seq) return
  if (!res.ok) {
    set({ thread: run, busy: false, error: res.error })
    return
  }
  await drive(res.data, my)
}

/** Steps whose Undo is on its way, so a second press does nothing. */
const undoing = new Set<string>()

/**
 * Undo on a step that changed Gio ATS. While Gio is mid-step the server holds the
 * conversation, so Undo waits for it (up to a minute) and then goes through; only that
 * step's line changes on screen, whatever Gio is doing meanwhile.
 */
export async function undoStep(stepId: string): Promise<{ ok: boolean; error?: string }> {
  const run = state.thread
  if (!run || undoing.has(stepId)) return { ok: false }
  undoing.add(stepId)
  set({ thread: state.thread })
  try {
    for (let tries = 0; tries < 24; tries++) {
      const res = await askWorker<AgentResponse>({ type: 'agent', action: 'undo', body: { run_id: run.id, step_id: stepId } })
      if (res.ok) {
        const step = res.data.run.steps.find((s) => s.id === stepId)
        const now = state.thread
        if (step && now && now.id === run.id) set({ thread: { ...now, steps: now.steps.map((s) => (s.id === stepId ? { ...s, undone: step.undone, detail: step.detail } : s)) } })
        return { ok: true }
      }
      if (res.code !== 'BUSY') return { ok: false, error: res.error }
      await new Promise((r) => setTimeout(r, 2500))
    }
    return { ok: false, error: 'Gio is still working. Try Undo again in a moment.' }
  } finally {
    undoing.delete(stepId)
    set({ thread: state.thread })
  }
}

export function isUndoing(stepId: string): boolean {
  return undoing.has(stepId)
}

export async function stopThread() {
  const run = state.thread
  if (!run?.id) return
  const my = ++seq
  void askWorker({ type: 'browser.stop' })
  set({ thread: { ...run, status: 'stopped', pending: null }, busy: true, progress: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'stop', body: { run_id: run.id } })
  if (my !== seq) return
  set({ thread: res.ok ? res.data.run : { ...run, status: 'stopped', pending: null }, busy: false })
  void askWorker({ type: 'browser.idle' })
  // Stopped with messages queued: they go now, so you don't write them again.
  if (state.queue.length) void sendQueued()
}

/** Carries on after a lost call (Retry). */
export async function retryThread() {
  const run = state.thread
  if (!run?.id) return
  const my = ++seq
  set({ busy: true, error: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: run.status === 'running' && run.pending?.kind !== 'browser' ? 'step' : 'get', body: { run_id: run.id } })
  if (my !== seq) return
  if (!res.ok) {
    set({ busy: false, error: res.error })
    return
  }
  await drive({ run: res.data.run, continue: res.data.continue || (res.data.run.status === 'running' && !res.data.run.pending) }, my)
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
  if (state.thread && !isEnded(state.thread.status)) void askWorker({ type: 'browser.stop' })
  void askWorker({ type: 'browser.idle' })
  queueRun = null
  set({ thread: null, busy: false, starting: null, error: null, progress: null, queue: [] })
}

/** Opens a conversation from the recent list. */
export async function openThread(id: string) {
  const my = ++seq
  if (queueRun !== id) {
    queueRun = null
    set({ queue: [] })
  }
  set({ busy: true, error: null, starting: null, progress: null })
  const res = await askWorker<AgentResponse>({ type: 'agent', action: 'get', body: { run_id: id } })
  if (my !== seq) return
  if (!res.ok) {
    set({ busy: false, error: res.error })
    return
  }
  const run = res.data.run
  await adoptQueue(run.id)
  if (run.status === 'running') await drive({ run, continue: !run.pending }, my)
  else set({ thread: run, busy: false })
}

/**
 * Deletes a conversation from the list (2026-12-19): it goes at once, with Undo in the
 * toast. Nothing is erased, and the Find searches it worked on stay in Gio. Deleting the
 * open conversation starts a new one; Undo brings it back.
 */
export async function removeThread(id: string) {
  const before = state.recent
  const wasOpen = state.thread?.id === id ? state.thread : null
  set({ recent: before ? before.filter((t) => t.id !== id) : before })
  if (wasOpen) newThread()
  const res = await askWorker<{ removed: boolean }>({ type: 'agent', action: 'remove', body: { run_id: id } })
  if (!res.ok) {
    set({ recent: before })
    if (wasOpen && !state.thread && !state.busy) set({ thread: wasOpen })
    showToast({ text: 'Couldn\u2019t delete the conversation', action: { label: 'Retry', onClick: () => void removeThread(id) } })
    return
  }
  showToast({ text: 'Conversation deleted', action: { label: 'Undo', onClick: () => void restoreThread(id, !!wasOpen) } })
}

export async function restoreThread(id: string, reopen = false) {
  const res = await askWorker<{ run: RunView; thread: ThreadSummary }>({ type: 'agent', action: 'restore', body: { run_id: id } })
  if (!res.ok) {
    showToast({ text: 'Couldn\u2019t bring the conversation back', action: { label: 'Retry', onClick: () => void restoreThread(id, reopen) } })
    return
  }
  const others = (state.recent ?? []).filter((t) => t.id !== res.data.thread.id)
  const at = (t: ThreadSummary) => new Date(t.updated_at ?? t.created_at).getTime()
  set({ recent: [...others, res.data.thread].sort((a, b) => at(b) - at(a)) })
  if (reopen && !state.thread && !state.busy && !state.starting) set({ thread: res.data.run })
}

export async function loadRecent() {
  const res = await askWorker<ThreadListResponse>({ type: 'agent', action: 'list' })
  if (res.ok) set({ recent: res.data.threads, recentError: null })
  else set({ recentError: res.error })
}

/** On the panel's first open: a new conversation, unless Gio is still in the middle of one (resumeOnOpen). */
async function resumeLatest() {
  if (resumed) return
  resumed = true
  const my = ++seq
  const res = await askWorker<ThreadListResponse>({ type: 'agent', action: 'list' })
  if (my !== seq || !res.ok) return
  set({ recent: res.data.threads })
  const live = resumeOnOpen(res.data.threads)
  if (live) await openThread(live)
}

export function useThread() {
  const [, bump] = useState(0)
  useEffect(() => {
    const l = () => bump((n) => n + 1)
    listeners.add(l)
    listenToWorker()
    void resumeLatest()
    return () => {
      listeners.delete(l)
    }
  }, [])
  const send = useCallback(sendMessage, [])
  return { state, send, queue: queueMessage, unqueue, takeBack: takeBackQueued, sendQueued, answer: answerQuestion, answerSend, answerReject, answerCriteria, undo: undoStep, stop: stopThread, retry: retryThread, note: noteToThread, patch: patchThread, fresh: newThread, open: openThread, loadRecent, remove: removeThread }
}
