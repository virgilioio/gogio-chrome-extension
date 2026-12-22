// Gio's hands in the browser. Phase 2 (2026-12-18) opened a hidden tab of Gio's own; Allan
// the same evening: "I'd prefer that Gio works right in the tab I'm on ... the feel of the work
// happening in front of you is the wow factor." So a conversation's browser steps run in the
// tab the recruiter is on when Gio first needs the browser (LinkedIn, Recruiter, Gio ATS or a
// new tab); on any other site Gio opens one tab in front instead, never navigating away from an
// email being written. That tab stays the conversation's even if the recruiter switches away.
// While Gio works, the page shows a purple frame and a brow with Stop (the content script);
// Stop there, or the recruiter clicking or typing on the page, halts the batch.
//
// 1.3.5 (2026-12-19, Allan: "use hidden tabs to do research ... instead of having EVERYTHING
// happen in sight of the user"): the bulk work runs in Gio's own background tab, in a tab group
// named Gio beside the recruiter's tab: reading a search's pages (collect_search) and saving
// people in full. One tab, one page at a time, at a person's pace: LinkedIn counts views from
// any tab. Searching with filters and sending stay in the recruiter's tab, in sight. The
// recruiter can click into the Gio tab to watch; the frame shows there too.
import { BROWSER_PROGRESS, BROWSER_TAB, BROWSER_USER_STOP, type WorkTabInfo } from '@/lib/messages'
import type { PageRead } from '@/lib/pageText'
import { COLLECT_PAGES_MAX, GIO_GROUP_TITLE, NEW_TAB_URL, collectProgressText, mergePeople, searchPageUrl, type CollectedPerson, STOPPED_TEXT, TOOK_OVER_TEXT, adoptsTab, browserProgress, needsBrowse, linkedinUrl, openableUrl, pageKindOf, pauseFor, pauseKindFor, personForSave, saveProgressText, type BrowserCall, type BrowserResult, type PageState, type ResumeMiss, type SaveCheck, type SaveOutcome, type SaveRow, type SaveTarget } from '@/lib/browser'

const TAB_KEY = 'gio.work.tab'
const BG_KEY = 'gio.bg.tab'
const LOAD_TIMEOUT_MS = 25_000
const CHECKPOINT_TEXT = 'LinkedIn asked for a security check. Finish it in the tab, then tell Gio to continue.'

type ContentReply<T> = ({ ok: true } & T) | { ok: false; error: string }

/** What the worker lends this module: the tab messenger and Gio's profile reader. */
export interface BrowserDeps {
  askTab<T>(tabId: number, message: Record<string, unknown>): Promise<ContentReply<T> | null>
  ensureContentScript(tabId: number): Promise<void>
  readProfile(page: PageRead): Promise<Record<string, unknown> | null>
  broadcast(message: Record<string, unknown>): void
  /** Keeps the account's connection note limit the invite box showed (300 with Premium, 200 without). */
  rememberNoteLimit?(limit: number): Promise<void>
  /** One call to chrome-extension-api with the recruiter's token. */
  api<T>(action: string, body: Record<string, unknown>): Promise<T>
  /** One call to helper-agent with the recruiter's token (1.5.0: the criteria check before a save). */
  agent<T>(action: string, body: Record<string, unknown>): Promise<T>
  /** Gio is about to press Save to PDF in this tab: the next PDF download is its (1.3.10). */
  expectPdf(tabId: number): void
  /** LinkedIn's PDF caught after `since`, read back; else why not (no download, or one that couldn't be read). */
  waitForPdf(since: number, tabId: number, timeoutMs: number): Promise<{ pdf: CaughtPdf } | { miss: 'no_download' | 'unreadable' }>
  /** Takes the caught PDF out of the recruiter's Downloads once Gio has it. */
  discardDownload(downloadId: number): Promise<void>
}

interface CaughtPdf {
  downloadId: number
  filename: string
  base64: string
}

interface StoredTab {
  tabId: number
  windowId: number
  /** The conversation this tab belongs to: a new conversation takes the tab you're on afresh. */
  runId: string | null
}

let stopped = false
let tookOver = false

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

/**
 * The conversation's tab: the one it already has, else the tab the recruiter is on when it is
 * LinkedIn, Gio ATS or empty, else a new tab in front, next to theirs.
 */
async function runTab(runId: string, deps: BrowserDeps, firstUrl: string | null): Promise<number> {
  const stored = await storedTab()
  if (stored && stored.runId === runId && (await tabInfo(stored.tabId))) return stored.tabId
  const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  let tabId: number
  let windowId: number
  if (current && current.id != null && adoptsTab(current.url)) {
    tabId = current.id
    windowId = current.windowId
  } else {
    const created = await chrome.tabs.create({
      url: firstUrl ?? NEW_TAB_URL,
      active: true,
      ...(current && current.id != null ? { windowId: current.windowId, index: current.index + 1 } : {}),
    })
    if (created.id == null) throw new StepError('Gio could not open a tab.', 'NO_TAB')
    tabId = created.id
    windowId = created.windowId
    await waitForLoad(tabId)
  }
  await chrome.storage.session.set({ [TAB_KEY]: { tabId, windowId, runId } satisfies StoredTab })
  await announceTab(deps)
  return tabId
}

interface StoredBg {
  tabId: number
  windowId: number
}

/** Gio's background tab, when it still exists. */
async function bgTab(): Promise<StoredBg | null> {
  const got = await chrome.storage.session.get(BG_KEY)
  const t = got[BG_KEY] as StoredBg | undefined
  if (!t || typeof t.tabId !== 'number') return null
  const tab = await tabInfo(t.tabId)
  if (!tab || tab.id == null) {
    await chrome.storage.session.remove(BG_KEY)
    return null
  }
  return { tabId: tab.id, windowId: tab.windowId }
}

/**
 * Gio's own tab for bulk work: opened in the background beside the recruiter's tab (never in
 * front), in a tab group named Gio, and kept for the next batch. Grouping is a nicety: a
 * browser that refuses it still gets the tab.
 */
async function gioTab(): Promise<number> {
  const existing = await bgTab()
  if (existing) return existing.tabId
  const work = await workTab()
  const [current] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  const anchor = work ? await tabInfo(work.tabId) : current ?? null
  // Opened blank, then sent to the page like every later step, so the first load is a normal navigation.
  const created = await chrome.tabs.create({
    url: 'about:blank',
    active: false,
    ...(anchor && anchor.id != null ? { windowId: anchor.windowId, index: anchor.index + 1 } : {}),
  })
  if (created.id == null) throw new StepError('Gio could not open its tab.', 'NO_TAB')
  await chrome.storage.session.set({ [BG_KEY]: { tabId: created.id, windowId: created.windowId } satisfies StoredBg })
  try {
    const groupId = await chrome.tabs.group({ tabIds: created.id, createProperties: { windowId: created.windowId } })
    await chrome.tabGroups.update(groupId, { title: GIO_GROUP_TITLE, color: 'purple', collapsed: false })
  } catch (err) {
    console.warn('[gio-helper] tab group:', err instanceof Error ? err.message : err)
  }
  return created.id
}

/** Gio's tab goes away once Gio is done, unless the recruiter is looking at it. */
async function closeGioTab(): Promise<void> {
  const bg = await bgTab()
  if (!bg) return
  const tab = await tabInfo(bg.tabId)
  if (tab?.active) return
  await chrome.storage.session.remove(BG_KEY)
  try {
    await chrome.tabs.remove(bg.tabId)
  } catch {
    // Already closed.
  }
}

/** A security check in Gio's tab: bring it to the front so the recruiter can finish it. */
async function showTab(tabId: number): Promise<void> {
  const tab = await tabInfo(tabId)
  if (!tab) return
  try {
    if (tab.groupId != null && tab.groupId >= 0) await chrome.tabGroups.update(tab.groupId, { collapsed: false })
  } catch {
    // No groups here.
  }
  await chrome.tabs.update(tabId, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
}

/** Gio's frame and cursor on the page, drawn again after every page load. */
async function takeControl(tabId: number, deps: BrowserDeps) {
  await deps.ensureContentScript(tabId)
  await deps.askTab(tabId, { type: 'gio.control', on: true })
}

async function navigate(tabId: number, url: string, deps: BrowserDeps) {
  const tab = await tabInfo(tabId)
  if (!tab || tab.url !== url) {
    await chrome.tabs.update(tabId, { url })
    await waitForLoad(tabId)
    await wait(800)
  }
  await takeControl(tabId, deps)
}

async function currentTabId(runId: string, deps: BrowserDeps): Promise<number> {
  const tabId = await runTab(runId, deps, null)
  const tab = await tabInfo(tabId)
  if (tab?.url && !adoptsTab(tab.url)) throw new StepError('Gio works only on LinkedIn and Gio ATS. Open a page there first.', 'NOT_HERE')
  await takeControl(tabId, deps)
  return tabId
}

/** What the server read [ref] as when Gio chose it; the page refuses the step if it now names something else. */
function expectOf(call: BrowserCall): string | null {
  return typeof call.input.expect === 'string' && call.input.expect ? call.input.expect : null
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
      const tabId = await runTab(runId, deps, url)
      await navigate(tabId, url, deps)
      progress('read')
      const page = await readState(tabId, deps)
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: null }
    }
    case 'read_page': {
      const tabId = await currentTabId(runId, deps)
      progress('read')
      const page = await readState(tabId, deps)
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: null }
    }
    case 'click':
    case 'type_text':
    case 'scroll': {
      const tabId = await currentTabId(runId, deps)
      const message =
        call.name === 'click'
          ? { type: 'gio.click', ref: Number(call.input.ref), expect: expectOf(call) }
          : call.name === 'type_text'
            ? { type: 'gio.type', ref: Number(call.input.ref), text: String(call.input.text ?? ''), submit: call.input.submit === true, expect: expectOf(call) }
            : { type: 'gio.scroll', direction: typeof call.input.direction === 'string' ? call.input.direction : 'down' }
      const reply = await deps.askTab<{ page: PageState; note: string | null }>(tabId, message)
      needReply(reply)
      // A click may have left for another page: the content script's read is of wherever we are now.
      // A click or a search that loaded a new page loses the frame with the old page: draw it again.
      if (call.name !== 'scroll') await takeControl(tabId, deps)
      const page = reply.page.kind === 'profile' && call.name === 'click' ? await readState(tabId, deps) : reply.page
      if (page.checkpoint) return checkpointResult(call.id, page)
      return { id: call.id, ok: true, page, error: null, code: null, note: reply.note }
    }
    case 'send_connection':
    case 'send_message': {
      const tabId = await currentTabId(runId, deps)
      const action = call.name === 'send_message' ? 'message' : 'connect'
      const text = typeof call.input.text === 'string' ? call.input.text : ''
      if (!text.trim()) throw new StepError('Nothing to send.', 'EMPTY')
      const want = typeof call.input.linkedin_url === 'string' ? call.input.linkedin_url : null
      const tab = await tabInfo(tabId)
      // The send goes to the profile the card named: if the tab wandered, bring it back there first.
      if (want && tab?.url && pageKindOf(tab.url) === 'profile' && !sameProfile(tab.url, want)) {
        await navigate(tabId, want, deps)
      }
      const reply = await deps.askTab<{ note: string; page: PageState; limit?: number }>(tabId, { type: 'gio.send', action, text })
      needReply(reply)
      if (reply.ok && typeof reply.limit === 'number') await deps.rememberNoteLimit?.(reply.limit)
      if (reply.page?.checkpoint) return checkpointResult(call.id, reply.page)
      return { id: call.id, ok: true, page: null, error: null, code: null, note: reply.note }
    }
    case 'collect_search':
      return await collectSearch(call, deps, (text) => deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: call.id, text }))
    case 'save_people': {
      const rows = (Array.isArray(call.input.rows) ? call.input.rows : []) as SaveRow[]
      const target = (call.input.target ?? { kind: 'pool' }) as SaveTarget
      const outcomes = await saveProfiles(runId, rows, target, deps, (text) => deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: call.id, text }))
      return { id: call.id, ok: true, page: null, error: null, code: null, note: JSON.stringify({ outcomes }) }
    }
    default:
      throw new StepError(`Gio does not know the step ${call.name}.`, 'UNKNOWN')
  }
}

/**
 * A whole LinkedIn people search in one step (collect_search, 1.3.5): its pages turned one by
 * one in Gio's background tab, at a person's pace, and the people read off each. Stops at the
 * last page, on Stop, or on a security check (then the tab comes to the front).
 */
export async function collectSearch(call: BrowserCall, deps: BrowserDeps, progress: (text: string) => void): Promise<BrowserResult> {
  const base = typeof call.input.url === 'string' ? call.input.url : ''
  const pages = Math.max(1, Math.min(COLLECT_PAGES_MAX, Math.round(Number(call.input.pages) || 1)))
  const first = searchPageUrl(base, 1)
  if (!first) throw new StepError('Gio reads only LinkedIn people searches.', 'BAD_URL')
  let people: CollectedPerson[] = []
  let read = 0
  let stoppedWhy: string | null = null
  progress(collectProgressText(1, pages, 0))
  const tabId = await gioTab()
  for (let n = 1; n <= pages; n++) {
    if (stopped || tookOver) {
      stoppedWhy = tookOver ? TOOK_OVER_TEXT : STOPPED_TEXT
      break
    }
    if (n > 1) {
      // A person reads a page of results before turning to the next.
      await wait(pauseFor('profile'))
      if (stopped || tookOver) {
        stoppedWhy = tookOver ? TOOK_OVER_TEXT : STOPPED_TEXT
        break
      }
    }
    progress(collectProgressText(n, pages, people.length))
    await navigate(tabId, searchPageUrl(base, n)!, deps)
    const reply = await deps.askTab<{ people: CollectedPerson[]; next: boolean; checkpoint: boolean }>(tabId, { type: 'gio.collect' })
    needReply(reply)
    if (reply.checkpoint) {
      await showTab(tabId)
      const page: PageState = { url: searchPageUrl(base, n)!, title: '', kind: 'search', text: '', elements: [], checkpoint: true, person: null }
      return { id: call.id, ok: false, page, error: CHECKPOINT_TEXT, code: 'CHECKPOINT', note: JSON.stringify({ people, pages: read, stopped: CHECKPOINT_TEXT }) }
    }
    read = n
    people = mergePeople(people, Array.isArray(reply.people) ? reply.people : [])
    if (!reply.people?.length || !reply.next || people.length >= 50) break
  }
  progress(collectProgressText(read || 1, pages, people.length))
  return { id: call.id, ok: true, page: null, error: null, code: null, note: JSON.stringify({ people, pages: read, stopped: stoppedWhy }) }
}

const PDF_WAIT_MS = 25_000

/**
 * Saving people in full (2026-12-18): for each new person, their profile opened in the
 * conversation's tab and read whole, LinkedIn's Save to PDF caught as their resume, and the
 * person saved with both; someone already in Gio is only added. One at a time, at a person's
 * pace; Stop, a take-over or a security check ends it after the person in hand.
 */
/**
 * LinkedIn's More > Save to PDF in a tab and the PDF it downloads, or which step fell short.
 * The wait is set before the click, so a download that finishes at once is still Gio's.
 */
/**
 * Runs a step with Gio's tab shown, then puts back the tab that was showing in its window.
 * The recruiter's own tab is never navigated; it just comes back to the front.
 */
async function inSight<T>(tabId: number, step: () => Promise<T>): Promise<T> {
  const tab = await tabInfo(tabId)
  if (!tab) return step()
  const [before] = await chrome.tabs.query({ active: true, windowId: tab.windowId })
  if (before?.id === tabId) return step()
  try {
    await chrome.tabs.update(tabId, { active: true })
    await wait(900)
    return await step()
  } finally {
    if (before?.id != null && (await tabInfo(before.id))) {
      try {
        await chrome.tabs.update(before.id, { active: true })
      } catch {
        // The recruiter closed it meanwhile.
      }
    }
  }
}

async function grabPdf(tabId: number, deps: BrowserDeps): Promise<{ pdf: CaughtPdf; miss: null } | { pdf: null; miss: ResumeMiss }> {
  const since = Date.now()
  deps.expectPdf(tabId)
  try {
    let clicked: Awaited<ReturnType<typeof deps.askTab<{ note: string }>>>
    try {
      clicked = await deps.askTab<{ note: string }>(tabId, { type: 'gio.savePdf' })
    } catch (err) {
      await deps.waitForPdf(since, tabId, 0)
      throw err
    }
    const note = clicked?.ok ? clicked.note : 'no_more'
    if (note !== 'clicked') {
      // Clears the wait it set.
      await deps.waitForPdf(since, tabId, 0)
      return { pdf: null, miss: note === 'no_item' ? 'no_item' : 'no_more' }
    }
    const got = await deps.waitForPdf(since, tabId, PDF_WAIT_MS)
    return 'pdf' in got ? { pdf: got.pdf, miss: null } : { pdf: null, miss: got.miss }
  } finally {
    await takeControl(tabId, deps)
  }
}

export async function saveProfiles(runId: string, rows: SaveRow[], target: SaveTarget, deps: BrowserDeps, progress: (text: string) => void): Promise<SaveOutcome[]> {
  const out: SaveOutcome[] = []
  let halt: string | null = null
  let front = false
  // Whether showing Gio's tab gets LinkedIn's PDF where the hidden tab didn't (null: untried).
  let seenHelps: boolean | null = null
  const n = rows.length
  for (let i = 0; i < n; i++) {
    const row = rows[i]
    const base: SaveOutcome = { key: row.key, name: row.name, status: 'not_run', resume: null, browsed: false, error: null }
    if (!halt && (stopped || tookOver)) halt = tookOver ? TOOK_OVER_TEXT : STOPPED_TEXT
    if (halt) {
      out.push({ ...base, error: halt })
      continue
    }
    // The search's criteria (1.5.0): each person is checked before anything is saved; Save anyway carries the check it overrides.
    const overriding = row.override === true && !!row.check_id
    const checkFor = async (person: Record<string, unknown> | null): Promise<{ id: string | null; held: SaveCheck | null }> => {
      if (overriding) return { id: row.check_id ?? null, held: null }
      progress(saveProgressText('check', row.name, i + 1, n))
      const res = await deps.agent<{ check: (Omit<SaveCheck, 'verdict'> & { verdict: 'passed' | 'failed' | 'unsure' }) | null }>('check', {
        run_id: runId,
        target,
        key: row.key,
        name: row.name,
        ...(person ? { person } : { candidate_id: row.candidate_id }),
      })
      const c = res?.check ?? null
      if (!c) return { id: null, held: null }
      if (c.verdict === 'passed') return { id: c.id, held: null }
      return { id: c.id, held: { id: c.id, verdict: c.verdict, reason: c.reason ?? null, checks: Array.isArray(c.checks) ? c.checks : [] } }
    }
    const gate = (checkId: string | null) => ({ run_id: runId, ...(checkId ? { check_id: checkId } : {}), ...(overriding ? { override: true } : {}) })
    try {
      if (!needsBrowse(row)) {
        const c = await checkFor(null)
        if (c.held) {
          out.push({ ...base, status: 'held', check: c.held })
          continue
        }
        progress(saveProgressText('save', row.name, i + 1, n))
        const res = await deps.api<{ candidate_action: string; association: { action: string } | null; resume?: string }>('add', { candidate_id: row.candidate_id, target, ...gate(c.id) })
        const already = res.association?.action === 'already_in_job' || (target.kind === 'pool' && res.candidate_action === 'updated')
        out.push({ ...base, status: already ? 'already' : 'saved' })
        continue
      }
      const url = openableUrl(linkedinUrl(row.linkedin_url))
      if (!url) {
        out.push({ ...base, status: 'failed', error: 'Not a LinkedIn profile address.' })
        continue
      }
      progress(saveProgressText('open', row.name, i + 1, n))
      await wait(pauseFor('action'))
      if (stopped || tookOver) {
        halt = tookOver ? TOOK_OVER_TEXT : STOPPED_TEXT
        out.push({ ...base, error: halt })
        continue
      }
      // In Gio's background tab (1.3.5); back in the conversation's own tab if LinkedIn
      // showed nothing there (a page that draws only when looked at).
      let tabId = front ? await runTab(runId, deps, url) : await gioTab()
      await navigate(tabId, url, deps)
      progress(saveProgressText('read', row.name, i + 1, n))
      let page = await readState(tabId, deps)
      if (!front && !page.checkpoint && page.kind === 'profile' && blankPage(page)) {
        front = true
        tabId = await runTab(runId, deps, url)
        await navigate(tabId, url, deps)
        page = await readState(tabId, deps)
      }
      if (page.checkpoint) {
        halt = CHECKPOINT_TEXT
        await showTab(tabId)
        out.push({ ...base, browsed: true, error: halt })
        continue
      }
      // A person reads a profile before acting on it.
      await wait(pauseFor('profile'))
      const person = personForSave(row, page.kind === 'profile' ? page.person : null)
      const checked = await checkFor(person)
      if (checked.held) {
        out.push({ ...base, status: 'held', browsed: true, check: checked.held })
        continue
      }
      let pdf: CaughtPdf | null = null
      let miss: ResumeMiss | null = null
      if (!stopped && !tookOver) {
        progress(saveProgressText('pdf', row.name, i + 1, n))
        // Gio's tab is out of sight, where LinkedIn may not draw its menus or start the
        // download. If nothing came, Gio shows its own tab for this one step and goes back to
        // the tab the recruiter was on (never moving theirs); once that's what works, the PDF
        // step is done in sight from then on, and if it doesn't help it isn't tried again.
        const tryInSight = !front && seenHelps !== false
        let got = front || seenHelps !== true ? await grabPdf(tabId, deps) : await inSight(tabId, () => grabPdf(tabId, deps))
        if (!got.pdf && tryInSight && seenHelps === null && (got.miss === 'no_more' || got.miss === 'no_download') && !stopped && !tookOver) {
          const again = await inSight(tabId, () => grabPdf(tabId, deps))
          seenHelps = !!again.pdf
          got = again.pdf ? again : got
        }
        pdf = got.pdf
        miss = got.pdf ? null : got.miss
      }
      progress(saveProgressText('save', row.name, i + 1, n))
      const body: Record<string, unknown> = { person, target, ...gate(checked.id) }
      if (pdf) body.resume = { filename: `${row.name} - LinkedIn.pdf`, file_base64: pdf.base64 }
      try {
        const res = await deps.api<{ candidate_action: string; association: { action: string } | null; resume?: 'stored' | 'kept' | 'none' }>('add', body)
        const already = res.association?.action === 'already_in_job' || (target.kind === 'pool' && res.candidate_action === 'updated')
        const resume = res.resume ?? (pdf ? 'stored' : 'none')
        out.push({ ...base, status: already ? 'already' : 'saved', browsed: true, resume, resume_miss: resume === 'none' ? miss : null })
      } finally {
        if (pdf) await deps.discardDownload(pdf.downloadId)
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err)
      out.push({ ...base, status: 'failed', browsed: needsBrowse(row), error: text })
      if (err instanceof StepError && (err.code === 'TAB_GONE' || err.code === 'NO_TAB' || err.code === 'NOT_HERE')) halt = text
    }
  }
  return out
}

/** A list card's Save: the same full save, with Stop cleared first like a new batch. */
export async function saveFromCard(runId: string, rows: SaveRow[], target: SaveTarget, deps: BrowserDeps, progress: (text: string) => void): Promise<SaveOutcome[]> {
  stopped = false
  return await saveProfiles(runId, rows, target, deps, progress)
}

/** A profile that drew next to nothing in the background tab: its text is a few words at most. */
function blankPage(page: PageState): boolean {
  return page.text.replace(/\s+/g, ' ').trim().length < BLANK_PAGE_TEXT
}
const BLANK_PAGE_TEXT = 120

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

/** Runs the agent's browser steps one after another, pausing like a person would; Stop or a take-over ends the batch. */
export async function runBrowserCalls(runId: string, calls: BrowserCall[], deps: BrowserDeps): Promise<BrowserResult[]> {
  stopped = false
  // A take-over stands until Gio has paused for it (idleBrowser): one made while the
  // server was thinking still stops the next batch, so the model hears it.
  const results: BrowserResult[] = []
  let halted = false
  const haltedResult = (call: BrowserCall): BrowserResult =>
    tookOver
      ? { id: call.id, ok: false, page: null, error: TOOK_OVER_TEXT, code: 'USER_TOOK_OVER', note: null }
      : stopped
        ? { id: call.id, ok: false, page: null, error: STOPPED_TEXT, code: 'STOPPED', note: null }
        : { id: call.id, ok: false, page: null, error: 'Not run: an earlier step did not go through.', code: 'NOT_RUN', note: null }
  for (const call of calls) {
    if (halted || stopped || tookOver) {
      results.push(haltedResult(call))
      continue
    }
    const nextIsProfile = call.name === 'open_page' && pageKindOf(openableUrl(call.input.url) ?? '') === 'profile'
    deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: call.id, text: browserProgress(call, 'pause') })
    await wait(pauseFor(pauseKindFor(call, nextIsProfile)))
    if (stopped || tookOver) {
      results.push(haltedResult(call))
      continue
    }
    try {
      const result = await runOne(runId, call, deps)
      // A take-over during the step: what Gio saw stands, but nothing more runs.
      results.push(tookOver && result.ok ? { ...result, note: [result.note, TOOK_OVER_TEXT].filter(Boolean).join(' ') } : result)
      if (!result.ok) halted = true
    } catch (err) {
      const code = err instanceof StepError ? err.code : 'STEP_FAILED'
      const text = err instanceof Error ? err.message : String(err)
      results.push({ id: call.id, ok: false, page: null, error: text, code, note: null })
      if (code === 'TAB_GONE' || code === 'NO_TAB' || code === 'NOT_HERE') halted = true
    }
  }
  deps.broadcast({ type: BROWSER_PROGRESS, runId, callId: null, text: null })
  return results
}

export function stopBrowser() {
  stopped = true
}

/** Stop on the page's brow: halt the batch and tell the panel, which stops the conversation. */
export function userStopped(deps: BrowserDeps) {
  stopped = true
  deps.broadcast({ type: BROWSER_USER_STOP })
}

/** The recruiter clicked or typed on the page: Gio pauses and the model hears why. */
export function userTookOver() {
  tookOver = true
}

/** The frame and the cursor leave the page when Gio is done, stopped or waiting for you. */
export async function idleBrowser(deps: BrowserDeps) {
  stopped = true
  tookOver = false
  const tab = await workTab()
  if (tab) await deps.askTab(tab.tabId, { type: 'gio.control', on: false })
  const bg = await bgTab()
  if (bg) await deps.askTab(bg.tabId, { type: 'gio.control', on: false })
  await closeGioTab()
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
  chrome.tabs.onActivated.addListener(() => void announceTab(deps))
}
