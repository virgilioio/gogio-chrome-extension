// Gio's working tab (phase 2, 2026-12-18): one LinkedIn or Gio tab of its
// own, opened next to the recruiter's the first time the agent needs the
// browser and kept for the rest. The worker runs the agent's browser steps
// there one after another, at a human pace, through the content script, and
// answers each with the page as text with numbered elements; on a profile it
// also has Gio's reader structure the person. The recruiter's own tab is
// never touched. Stop abandons the step in flight and skips the rest.
import { BROWSER_PROGRESS, BROWSER_TAB, type WorkTabInfo } from '@/lib/messages'
import type { PageRead } from '@/lib/pageText'
import { browserProgress, openableUrl, pageKindOf, pauseFor, pauseKindFor, type BrowserCall, type BrowserResult, type PageState } from '@/lib/browser'

const TAB_KEY = 'gio.work.tab'
const LOAD_TIMEOUT_MS = 25_000
const CHECKPOINT_TEXT = 'LinkedIn asked for a security check. Finish it in the tab, then tell Gio to continue.'

type ContentReply<T> = ({ ok: true } & T) | { ok: false; error: string }

/** What the worker lends this module: the tab messenger and Gio's profile reader. */
export interface BrowserDeps {
  askTab<T>(tabId: number, message: Record<string, unknown>): Promise<ContentReply<T> | null>
  ensureContentScript(tabId: number): Promise<void>
  readProfile(page: PageRead): Promise<Record<string, unknown> | null>
  broadcast(message: Record<string, unknown>): void
}

interface StoredTab {
  tabId: number
  windowId: number
}

let stopped = false

class StepError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
  }
}

async function storedTab(): Promise<StoredTab | null> {
  const got = await chrome.storage.session.get(TAB_KEY)
  const t = got[TAB_KEY] as StoredTab | undefined
  return t && typeof t.tabId === 'number' ? t : null
}

async function tabInfo(tabId: number): Promise<chrome.tabs.Tab | null> {
  try {
    return await chrome.tabs.get(tabId)
  } catch {
    return null
  }
}

/** The working tab, when it still exists. */
export async function workTab(): Promise<WorkTabInfo | null> {
  const stored = await storedTab()
  if (!stored) return null
  const tab = await tabInfo(stored.tabId)
  if (!tab || tab.id == null) {
    await chrome.storage.session.remove(TAB_KEY)
    return null
  }
  return { tabId: tab.id, windowId: tab.windowId, url: tab.url ?? null, title: tab.title ?? null }
}

async function announceTab(deps: BrowserDeps) {
  deps.broadcast({ type: BROWSER_TAB, tab: await workTab() })
}

function waitForLoad(tabId: number, timeoutMs = LOAD_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      chrome.tabs.onUpdated.removeListener(onUpdated)
      clearTimeout(timer)
      resolve()
    }
    const onUpdated = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (id === tabId && change.status === 'complete') finish()
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
    const timer = setTimeout(finish, timeoutMs)
    // Already complete (a page that loaded before we listened).
    void tabInfo(tabId).then((t) => {
      if (t && t.status === 'complete' && t.url && !t.url.startsWith('about:')) setTimeout(finish, 300)
    })
  })
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Opens the working tab next to the recruiter's, or brings the one we have. */
async function ensureWorkTab(url: string, deps: BrowserDeps): Promise<number> {
  const existing = await workTab()
  if (existing) {
    await chrome.tabs.update(existing.tabId, { url })
    await waitForLoad(existing.tabId)
    return existing.tabId
  }
  const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  const created = await chrome.tabs.create({
    url,
    active: false,
    ...(current && current.id != null ? { windowId: current.windowId, index: current.index + 1 } : {}),
  })
  if (created.id == null) throw new StepError('Gio could not open a tab of its own.', 'NO_TAB')
  await chrome.storage.session.set({ [TAB_KEY]: { tabId: created.id, windowId: created.windowId } satisfies StoredTab })
  await waitForLoad(created.id)
  await announceTab(deps)
  return created.id
}

async function currentTabId(deps: BrowserDeps): Promise<number> {
  const tab = await workTab()
  if (!tab) throw new StepError('Gio has no working tab yet; open a page first.', 'NO_TAB')
  await deps.ensureContentScript(tab.tabId)
  return tab.tabId
}

function needReply<T>(reply: ContentReply<T> | null): asserts reply is { ok: true } & T {
  if (!reply) throw new StepError('Gio could not reach its tab. It may have been closed; open the page again.', 'TAB_GONE')
  if (!reply.ok) throw new StepError(reply.error, 'STEP_FAILED')
}

/** The page as the model reads it; on a profile, with the person as Gio's reader structured them. */
async function readState(tabId: number, deps: BrowserDeps): Promise<PageState> {
  const reply = await deps.askTab<{ page: PageState }>(tabId, { type: 'gio.pageState' })
  needReply(reply)
  const page = reply.page
  if (page.checkpoint) return page
  if (page.kind === 'profile') {
    const read = await deps.askTab<{ page: PageRead }>(tabId, { type: 'gio.readPage' })
    if (read?.ok) {
      try {
        page.person = await deps.readProfile(read.page)
      } catch (err) {
        console.warn('[gio-helper] profile read failed:', err instanceof Error ? err.message : err)
      }
    }
  }
  return page
}

function checkpointResult(id: string, page: PageState): BrowserResult {
  return { id, ok: false, page, error: CHECKPOINT_TEXT, code: 'CHECKPOINT', note: null }
}

async function runOne(runId: string, call: BrowserCall, deps: BrowserDeps): Promise<BrowserResult> {
  const progress = (phase: 'pause' | 'run' | 'read') => deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: call.id, text: browserProgress(call, phase) })
  progress('run')
  switch (call.name) {
    case 'open_page': {
      const url = openableUrl(call.input.url)
      if (!url) throw new StepError('Gio opens only https addresses on linkedin.com and app.gogio.io.', 'BAD_URL')
      const tabId = await ensureWorkTab(url, deps)
      await wait(800)
      await deps.ensureContentScript(tabId)
      await deps.askTab(tabId, { type: 'gio.cursor', op: 'show' })
      progress('read')
      const page = await readState(tabId, deps)
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: null }
    }
    case 'read_page': {
      const tabId = await currentTabId(deps)
      progress('read')
      const page = await readState(tabId, deps)
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: null }
    }
    case 'click':
    case 'type_text':
    case 'scroll': {
      const tabId = await currentTabId(deps)
      const message =
        call.name === 'click'
          ? { type: 'gio.click', ref: Number(call.input.ref) }
          : call.name === 'type_text'
            ? { type: 'gio.type', ref: Number(call.input.ref), text: String(call.input.text ?? ''), submit: call.input.submit === true }
            : { type: 'gio.scroll', direction: typeof call.input.direction === 'string' ? call.input.direction : 'down' }
      const reply = await deps.askTab<{ page: PageState; note: string | null }>(tabId, message)
      needReply(reply)
      // A click may have left for another page: the content script's read is of wherever we are now.
      const page = reply.page.kind === 'profile' && call.name === 'click' ? await readState(tabId, deps) : reply.page
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: reply.note }
    }
    case 'send_connection':
    case 'send_message': {
      const tabId = await currentTabId(deps)
      const action = call.name === 'send_message' ? 'message' : 'connect'
      const text = typeof call.input.text === 'string' ? call.input.text : ''
      if (!text.trim()) throw new StepError('Nothing to send.', 'EMPTY')
      const want = typeof call.input.linkedin_url === 'string' ? call.input.linkedin_url : null
      const tab = await tabInfo(tabId)
      // The send goes to the profile the card named: if the tab wandered, bring it back there first.
      if (want && tab?.url && pageKindOf(tab.url) === 'profile' && !sameProfile(tab.url, want)) {
        await chrome.tabs.update(tabId, { url: want })
        await waitForLoad(tabId)
        await wait(800)
        await deps.ensureContentScript(tabId)
      }
      const reply = await deps.askTab<{ note: string; page: PageState }>(tabId, { type: 'gio.send', action, text })
      needReply(reply)
      if (reply.page?.checkpoint) return checkpointResult(call.id, reply.page)
      return { id: call.id, ok: true, page: null, error: null, code: null, note: reply.note }
    }
    default:
      throw new StepError(`Gio does not know the step ${call.name}.`, 'UNKNOWN')
  }
}

function sameProfile(a: string, b: string): boolean {
  const slug = (u: string) => {
    try {
      return new URL(u).pathname.replace(/\/+$/, '').toLowerCase()
    } catch {
      return u
    }
  }
  return slug(a) === slug(b)
}

/** Runs the agent's browser steps one after another, pausing like a person would; Stop ends the batch. */
export async function runBrowserCalls(runId: string, calls: BrowserCall[], deps: BrowserDeps): Promise<BrowserResult[]> {
  stopped = false
  const results: BrowserResult[] = []
  let halted = false
  for (const call of calls) {
    if (halted || stopped) {
      results.push({ id: call.id, ok: false, page: null, error: stopped ? 'Stopped.' : 'Not run: an earlier step did not go through.', code: stopped ? 'STOPPED' : 'NOT_RUN', note: null })
      continue
    }
    const nextIsProfile = call.name === 'open_page' && pageKindOf(openableUrl(call.input.url) ?? '') === 'profile'
    deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: call.id, text: browserProgress(call, 'pause') })
    await wait(pauseFor(pauseKindFor(call, nextIsProfile)))
    if (stopped) {
      results.push({ id: call.id, ok: false, page: null, error: 'Stopped.', code: 'STOPPED', note: null })
      continue
    }
    try {
      const result = await runOne(runId, call, deps)
      results.push(result)
      if (!result.ok) halted = true
    } catch (err) {
      const code = err instanceof StepError ? err.code : 'STEP_FAILED'
      const text = err instanceof Error ? err.message : String(err)
      results.push({ id: call.id, ok: false, page: null, error: text, code, note: null })
      if (code === 'TAB_GONE' || code === 'NO_TAB') halted = true
    }
  }
  deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: null, text: null })
  return results
}

export function stopBrowser() {
  stopped = true
}

/** The cursor leaves the page when the conversation is over. */
export async function idleBrowser(deps: BrowserDeps) {
  stopped = true
  const tab = await workTab()
  if (tab) await deps.askTab(tab.tabId, { type: 'gio.cursor', op: 'hide' })
}

export async function showWorkTab(): Promise<boolean> {
  const tab = await workTab()
  if (!tab) return false
  await chrome.tabs.update(tab.tabId, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
  return true
}

/** Keeps the stored tab honest when the recruiter closes it. */
export function watchWorkTab(deps: BrowserDeps) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    void storedTab().then(async (stored) => {
      if (stored && stored.tabId === tabId) {
        await chrome.storage.session.remove(TAB_KEY)
        await announceTab(deps)
      }
    })
  })
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (!change.url && !change.title) return
    void storedTab().then((stored) => {
      if (stored && stored.tabId === tabId) void announceTab(deps)
    })
  })
}
