// Gio Helper's service worker: holds the session, answers the side panel,
// calls Gio, reads LinkedIn pages through the content script and catches
// LinkedIn's Save-to-PDF downloads.
import { AGENT_URL, API_URL, ATS_URL, SUPABASE_ANON_KEY } from '@/lib/config'
import {
  AUTH_CHANGED, BROWSER_PROGRESS, BROWSER_TAB, NOTE_LIMIT_KEY, RESUME_CAUGHT, SAVE_PROGRESS,
  type AuthState, type BrowserRunResponse, type PendingResume, type SignedIn, type WorkerRequest, type WorkerResponse,
} from '@/lib/messages'
import type { PageRead } from '@/lib/pageText'
import type { LinkedinPerson } from '@/lib/api'
import { linkedinUrl, needsBrowse, type SaveOutcome, type SaveRow } from '@/lib/browser'
import { currentSession, signIn, signOut, SignInCancelled, supabase } from './session'
import { idleBrowser, runBrowserCalls, saveFromCard, showWorkTab, stopBrowser, userStopped, userTookOver, watchWorkTab, workTab, type BrowserDeps } from './browser'

// The toolbar icon opens the side panel (no popup).
chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
})
// Also on every worker start: the behaviour is per-profile state Chrome keeps, but
// setting it again is harmless and covers a profile where onInstalled never ran.
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })

/** What chrome-extension-api says about the signed-in person (action me). */
interface MeResponse {
  user_id: string
  email: string | null
  full_name: string | null
  avatar_url?: string | null
  role?: string | null
  tenant_id: string | null
  tenant_name: string | null
  booking_url?: string | null
  credits_left?: number | null
}

class GatewayError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
  }
}

async function callApi<T>(action: string, body: Record<string, unknown> = {}, url: string = API_URL): Promise<T> {
  const session = await currentSession()
  if (!session) throw new GatewayError('Not signed in.', 401, 'SIGN_IN')
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ action, ...body }),
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const obj = data && typeof data === 'object' ? (data as { error?: unknown; error_code?: unknown }) : {}
    const message = typeof obj.error === 'string' ? obj.error : `Gio answered ${res.status}.`
    throw new GatewayError(message, res.status, typeof obj.error_code === 'string' ? obj.error_code : undefined)
  }
  return data as T
}

async function authState(): Promise<AuthState> {
  const session = await currentSession()
  if (!session) return { status: 'signed_out' }
  const email = session.user.email ?? ''
  try {
    const me = await callApi<MeResponse>('me')
    const signedIn: SignedIn = {
      email: me.email || email,
      userId: me.user_id,
      fullName: me.full_name ?? null,
      avatarUrl: me.avatar_url ?? null,
      role: me.role ?? null,
      tenantId: me.tenant_id ?? null,
      tenantName: me.tenant_name ?? null,
      bookingUrl: me.booking_url ?? null,
      creditsLeft: typeof me.credits_left === 'number' ? me.credits_left : null,
    }
    return { status: 'signed_in', me: signedIn }
  } catch (err) {
    if (err instanceof GatewayError && err.status === 401) {
      // The session is no good any more: forget it so the panel offers Sign in.
      await signOut()
      return { status: 'signed_out' }
    }
    if (err instanceof GatewayError && err.status === 403) {
      return { status: 'refused', email, reason: err.message }
    }
    throw err
  }
}

function broadcast(message: Record<string, unknown>) {
  // No listener open is fine; sendMessage rejects then, and we ignore it.
  chrome.runtime.sendMessage(message).catch(() => undefined)
}

// ---------- the page ----------

type ContentReply<T> = { ok: true } & T | { ok: false; error: string }

function askTab<T>(tabId: number, message: Record<string, unknown>): Promise<ContentReply<T> | null> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (reply?: ContentReply<T>) => {
      if (chrome.runtime.lastError || !reply) resolve(null)
      else resolve(reply)
    })
  })
}

/** The content script answers, injecting it into a tab that was open before the install. */
async function ensureContentScript(tabId: number): Promise<void> {
  const pong = await askTab<Record<string, never>>(tabId, { type: 'gio.ping' })
  if (pong?.ok) return
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/page.js'] })
  const again = await askTab<Record<string, never>>(tabId, { type: 'gio.ping' })
  if (!again?.ok) throw new Error('Gio could not reach this page. Reload the LinkedIn tab and try again.')
}

async function readPage(tabId: number): Promise<PageRead> {
  await ensureContentScript(tabId)
  const reply = await askTab<{ page: PageRead }>(tabId, { type: 'gio.readPage' })
  if (!reply) throw new Error('Gio could not reach this page. Reload the LinkedIn tab and try again.')
  if (!reply.ok) throw new Error(reply.error)
  return reply.page
}

// ---------- Gio's working tab ----------

const browserDeps: BrowserDeps = {
  askTab,
  ensureContentScript,
  /** The profile text from the working tab goes through Gio's reader, as the panel's own reads do. */
  async readProfile(page: PageRead) {
    if (page.text.length < 40) return null
    const read = await callApi<{ person: LinkedinPerson }>('read_profile', { url: page.url, title: page.title, text: page.text })
    return read.person ? { ...read.person, linkedin_url: read.person.linkedin_url ?? page.url } : null
  },
  broadcast,
  api: (action, body) => callApi(action, body),
  agent: (action, body) => callApi(action, body, AGENT_URL),
  async rememberNoteLimit(limit) {
    await chrome.storage.local.set({ [NOTE_LIMIT_KEY]: limit })
  },
  expectPdf(tabId) {
    gioExpect = { tabId, since: Date.now() }
    gioCaught = null
  },
  async waitForPdf(since, tabId, timeoutMs) {
    // The PDF Gio's own click made (1.3.10): caught for this tab by the download listener,
    // whatever its address and whichever tab is in front, then read back through Gio's tab
    // (LinkedIn's own signed link, or the page's blob), else by the worker with the session.
    const until = Date.now() + timeoutMs
    try {
      while (Date.now() < until) {
        const got = gioCaught
        if (got && got.at >= since) {
          gioCaught = null
          const base64 = await readDownload(got.url, tabId)
          if (!base64) return { miss: 'unreadable' as const }
          return { pdf: { downloadId: got.downloadId, filename: got.filename, base64 } }
        }
        await new Promise((r) => setTimeout(r, 400))
      }
      return { miss: 'no_download' as const }
    } finally {
      gioExpect = null
    }
  },
  async discardDownload(downloadId) {
    // The PDF lives in Gio now; the copy in the recruiter's Downloads would only pile up.
    try {
      await chrome.downloads.removeFile(downloadId)
    } catch {
      // Already moved or opened by the recruiter: leave it.
    }
    try {
      await chrome.downloads.erase({ id: downloadId })
    } catch {
      // Nothing to tidy.
    }
  },
}
watchWorkTab(browserDeps)

// ---------- resumes ----------

const PENDING_KEY = 'gio.resume.pending'

function isLinkedinUrl(url: string | undefined | null): boolean {
  if (!url) return false
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    return host === 'linkedin.com' || host.endsWith('.linkedin.com')
  } catch {
    return false
  }
}

async function pendingResume(): Promise<PendingResume | null> {
  const got = await chrome.storage.session.get(PENDING_KEY)
  const p = got[PENDING_KEY] as PendingResume | undefined
  if (!p) return null
  // A catch older than 20 minutes is stale: the person has moved on.
  if (Date.now() - p.at > 20 * 60_000) {
    await chrome.storage.session.remove(PENDING_KEY)
    return null
  }
  return p
}

/**
 * A save in Gio's background tab waiting for LinkedIn's PDF (1.3.10): the next PDF that
 * finishes downloading belongs to it. Before, the catch went by the LinkedIn tab in front
 * (the recruiter's search, not Gio's profile tab) and no saved person ever got their PDF.
 */
let gioExpect: { tabId: number; since: number } | null = null
let gioCaught: { downloadId: number; filename: string; url: string; at: number } | null = null

function base64Of(buf: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** A finished download's bytes: through the tab that made it, else fetched by the worker with the LinkedIn session. */
async function readDownload(url: string, tabId: number): Promise<string | null> {
  try {
    const reply = await askTab<{ file: { base64: string; size: number; type: string } }>(tabId, { type: 'gio.fetchFile', url })
    if (reply?.ok && reply.file.size > 0) return reply.file.base64
  } catch {
    // The tab couldn't read it; try from here.
  }
  if (!/^https:/.test(url) || !isLinkedinUrl(url)) return null
  try {
    const res = await fetch(url, { credentials: 'include' })
    if (!res.ok) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    return buf.length ? base64Of(buf) : null
  } catch {
    return null
  }
}

chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state?.current !== 'complete') return
  void (async () => {
    const [item] = await chrome.downloads.search({ id: delta.id })
    if (!item) return
    const name = item.filename.split(/[\\/]/).pop() || 'resume.pdf'
    const isPdf = /\.pdf$/i.test(name) || item.mime === 'application/pdf'
    if (!isPdf) return
    if (gioExpect && Date.parse(item.startTime) >= gioExpect.since - 1000) {
      gioCaught = { downloadId: item.id, filename: name, url: item.finalUrl || item.url, at: Date.now() }
      return
    }
    let fromLinkedin = isLinkedinUrl(item.url) || isLinkedinUrl(item.referrer)
    let tabId: number | null = null
    let profileUrl: string | null = null
    // The tab that had the profile open: the active LinkedIn tab, since downloads
    // don't say which tab started them.
    const tabs = await chrome.tabs.query({ active: true })
    const tab = tabs.find((t) => isLinkedinUrl(t.url))
    if (tab?.id != null) {
      tabId = tab.id
      profileUrl = tab.url ?? null
      if (/\/in\//.test(tab.url ?? '')) fromLinkedin = true
    }
    if (!fromLinkedin) return
    const pending: PendingResume = { downloadId: item.id, filename: name, url: item.url, tabId, profileUrl, at: Date.now() }
    await chrome.storage.session.set({ [PENDING_KEY]: pending })
    broadcast({ type: RESUME_CAUGHT, resume: pending })
  })()
})

/** The caught PDF as base64, fetched by the LinkedIn tab (its own signed link). */
async function takeResume(): Promise<{ filename: string; base64: string; size: number }> {
  const pending = await pendingResume()
  if (!pending) throw new Error('No resume is waiting.')
  if (pending.tabId == null || !/^https?:/.test(pending.url)) {
    throw new Error('Gio could not read the downloaded file. Drop it in the panel instead.')
  }
  try {
    await ensureContentScript(pending.tabId)
  } catch {
    throw new Error('Gio could not read the downloaded file. Drop it in the panel instead.')
  }
  const reply = await askTab<{ file: { base64: string; size: number; type: string } }>(pending.tabId, { type: 'gio.fetchFile', url: pending.url })
  if (!reply || !reply.ok) throw new Error('Gio could not read the downloaded file. Drop it in the panel instead.')
  await chrome.storage.session.remove(PENDING_KEY)
  return { filename: pending.filename, base64: reply.file.base64, size: reply.file.size }
}

// ---------- requests ----------

async function handle(request: WorkerRequest): Promise<WorkerResponse> {
  switch (request.type) {
    case 'auth.status':
      return { ok: true, data: await authState() }
    case 'auth.signIn': {
      try {
        await signIn()
      } catch (err) {
        if (err instanceof SignInCancelled) return { ok: false, error: err.message, code: 'cancelled' }
        throw err
      }
      const state = await authState()
      broadcast({ type: AUTH_CHANGED, state })
      return { ok: true, data: state }
    }
    case 'auth.signOut': {
      await signOut()
      const state: AuthState = { status: 'signed_out' }
      broadcast({ type: AUTH_CHANGED, state })
      return { ok: true, data: state }
    }
    case 'api': {
      try {
        return { ok: true, data: await callApi(request.action, request.body) }
      } catch (err) {
        if (err instanceof GatewayError) {
          const code = err.code ?? (err.status === 401 ? 'unauthorized' : err.status === 403 ? 'refused' : undefined)
          return { ok: false, error: err.message, code }
        }
        throw err
      }
    }
    case 'agent': {
      try {
        return { ok: true, data: await callApi(request.action, request.body, AGENT_URL) }
      } catch (err) {
        if (err instanceof GatewayError) return { ok: false, error: err.message, code: err.code ?? (err.status === 401 ? 'unauthorized' : undefined) }
        throw err
      }
    }
    case 'page.read':
      return { ok: true, data: await readPage(request.tabId) }
    case 'resume.pending':
      return { ok: true, data: await pendingResume() }
    case 'resume.take':
      return { ok: true, data: await takeResume() }
    case 'resume.clear':
      await chrome.storage.session.remove(PENDING_KEY)
      return { ok: true, data: null }
    case 'open': {
      const url = request.url.startsWith('/') ? `${ATS_URL}${request.url}` : request.url.startsWith(`${ATS_URL}/`) ? request.url : linkedinUrl(request.url)
      if (!url) return { ok: false, error: 'Not a Gio or LinkedIn address.' }
      await chrome.tabs.create({ url })
      return { ok: true, data: null }
    }
    case 'browser.run': {
      const results = await runBrowserCalls(request.runId, request.calls, browserDeps)
      return { ok: true, data: { results } satisfies BrowserRunResponse }
    }
    case 'browser.stop':
      stopBrowser()
      return { ok: true, data: null }
    case 'browser.idle':
      await idleBrowser(browserDeps)
      return { ok: true, data: null }
    case 'browser.show':
      return { ok: true, data: await showWorkTab() }
    case 'browser.status':
      return { ok: true, data: await workTab() }
    case 'browser.userStop':
      userStopped(browserDeps)
      return { ok: true, data: null }
    case 'browser.userTookOver':
      userTookOver()
      return { ok: true, data: null }
    case 'save.profiles': {
      // The conversation's limits hold for the card's own Save too: the server counts the opens first.
      const browse = request.rows.filter(needsBrowse).length
      let allowed = 0
      let reason: string | null = null
      if (browse) {
        try {
          const r = await callApi<{ allowed: number; reason: string | null }>('save_reserve', { run_id: request.runId, count: browse }, AGENT_URL)
          allowed = r.allowed
          reason = r.reason
        } catch (err) {
          if (err instanceof GatewayError) return { ok: false, error: err.message, code: err.code }
          throw err
        }
      }
      let left = allowed
      const rows: SaveRow[] = []
      const held: SaveOutcome[] = []
      for (const row of request.rows) {
        if (!needsBrowse(row)) rows.push(row)
        else if (left > 0) {
          rows.push(row)
          left -= 1
        } else held.push({ key: row.key, name: row.name, status: 'not_run', resume: null, browsed: false, error: reason ?? 'The profile limit for now.' })
      }
      const total = rows.length
      let done = 0
      const outcomes = await saveFromCard(request.runId, rows, request.target, browserDeps, (text) => {
        broadcast({ type: SAVE_PROGRESS, listId: request.listId, text, done, total })
      })
      done = total
      await idleBrowser(browserDeps)
      broadcast({ type: SAVE_PROGRESS, listId: request.listId, text: null, done, total })
      return { ok: true, data: { outcomes: [...outcomes, ...held], reason: held.length ? reason : null } }
    }
    case 'save.stop':
      stopBrowser()
      return { ok: true, data: null }
    default:
      return { ok: false, error: 'Unknown request.' }
  }
}

chrome.runtime.onMessage.addListener((message: WorkerRequest | { type: string }, _sender, sendResponse) => {
  if (!message || typeof message !== 'object' || !('type' in message)) return false
  if (message.type === AUTH_CHANGED || message.type === RESUME_CAUGHT || message.type === BROWSER_PROGRESS || message.type === BROWSER_TAB || message.type === SAVE_PROGRESS) return false // our own broadcasts, echoed back
  if (typeof message.type === 'string' && message.type.startsWith('gio.')) return false // content-script traffic
  handle(message as WorkerRequest)
    .then(sendResponse)
    .catch((err: unknown) => {
      const text = err instanceof Error ? err.message : String(err)
      const offline = /failed to fetch|networkerror|network request failed/i.test(text)
      sendResponse({
        ok: false,
        error: offline ? "Gio couldn't be reached. Check your connection and try again." : text,
        code: offline ? 'network' : undefined,
      } satisfies WorkerResponse)
    })
  return true // async
})

// Warm the client so the first panel request doesn't pay for it.
void supabase()
