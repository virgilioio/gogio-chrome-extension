// Everything the side panel asks the service worker, and what comes back.
// The worker is the only place that holds the session; the panel never sees
// a token, it only asks for work to be done.

export interface SignedIn {
  email: string
  userId: string
  fullName: string | null
  avatarUrl: string | null
  /** Your role in the workspace, in Gio's words: Owner, Admin, Member... */
  role: string | null
  tenantId: string | null
  tenantName: string | null
  /** Your booking link, when you have one. */
  bookingUrl: string | null
  /** Credits left this cycle, or null when the workspace has none set up. */
  creditsLeft: number | null
}

export type AuthState =
  | { status: 'signed_out' }
  | { status: 'signed_in'; me: SignedIn }
  /** Signed in, but Gio refused (no seat, no workspace): the reason, in Gio's words. */
  | { status: 'refused'; email: string; reason: string }

/** A résumé PDF LinkedIn's Save to PDF just downloaded, waiting in the panel. */
export interface PendingResume {
  downloadId: number
  filename: string
  url: string
  tabId: number | null
  /** The profile the tab showed when the download finished. */
  profileUrl: string | null
  at: number
}

import type { BrowserCall, BrowserResult, SaveRow, SaveTarget } from './browser'

/** Gio's working tab, as the panel hears about it. */
export interface WorkTabInfo {
  tabId: number
  windowId: number
  url: string | null
  title: string | null
}

export type WorkerRequest =
  | { type: 'auth.status' }
  | { type: 'auth.signIn' }
  | { type: 'auth.signOut' }
  /** One call to chrome-extension-api: { action, ...body }. */
  | { type: 'api'; action: string; body?: Record<string, unknown> }
  /** One call to helper-agent (Let Gio work): start, step, stop, get, list. */
  | { type: 'agent'; action: string; body?: Record<string, unknown> }
  /** Reads the LinkedIn profile open in the tab the panel sits beside. */
  | { type: 'page.read'; tabId: number }
  | { type: 'resume.pending' }
  /** Fetches the caught PDF through the tab and returns it as base64. */
  | { type: 'resume.take' }
  | { type: 'resume.clear' }
  | { type: 'open'; url: string }
  /** Runs the agent's browser steps in Gio's working tab, one after another at a human pace. */
  | { type: 'browser.run'; runId: string; calls: BrowserCall[] }
  /** Stop: the step in flight is abandoned and the rest are not run. */
  | { type: 'browser.stop' }
  /** The conversation ended: the cursor leaves the page. */
  | { type: 'browser.idle' }
  /** Brings the working tab to the front. */
  | { type: 'browser.show' }
  /** Where the working tab is, or null when Gio has none. */
  | { type: 'browser.status' }
  /** From the page: the recruiter pressed Stop on the brow over the page. */
  | { type: 'browser.userStop' }
  /** From the page: the recruiter clicked or typed on the page while Gio worked. */
  | { type: 'browser.userTookOver' }
  /** A list card's Save: each new person's profile opened, read and saved with LinkedIn's PDF as the resume. */
  | { type: 'save.profiles'; runId: string; listId: string; rows: SaveRow[]; target: SaveTarget; label: string }
  /** Stop a list card's save after the person in hand. */
  | { type: 'save.stop' }

export interface BrowserRunResponse {
  results: BrowserResult[]
}

export type WorkerResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: 'cancelled' | 'unauthorized' | 'refused' | 'network' | string }

/** The side panel's one way to reach the worker. */
export function askWorker<T = unknown>(request: WorkerRequest): Promise<WorkerResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(request, (response?: WorkerResponse<T>) => {
      const err = chrome.runtime.lastError
      if (err || !response) {
        resolve({ ok: false, error: err?.message || 'Gio is not responding. Try closing and reopening the panel.' })
        return
      }
      resolve(response)
    })
  })
}

/** Fired by the worker whenever the signed-in state changes, so every open panel follows. */
export const AUTH_CHANGED = 'gio.auth.changed'
/** Fired by the worker when LinkedIn's Save to PDF finishes. */
export const RESUME_CAUGHT = 'gio.resume.caught'
/** Fired by the worker while it runs browser steps: { runId, callId, text }. */
export const BROWSER_PROGRESS = 'gio.browser.progress'
/** Fired by the worker when the working tab appears, moves or closes: { tab: WorkTabInfo | null }. */
export const BROWSER_TAB = 'gio.browser.tab'
/** Fired by the worker while a list card saves people in full: { listId, text, done, total }. */
/** The account's LinkedIn note limit the invite box last showed, kept in chrome.storage.local. */
export const NOTE_LIMIT_KEY = 'gio.noteLimit'
export const SAVE_PROGRESS = 'gio.save.progress'
/** Fired by the worker when the recruiter pressed Stop on the page: the panel stops the conversation. */
export const BROWSER_USER_STOP = 'gio.browser.userStop'
