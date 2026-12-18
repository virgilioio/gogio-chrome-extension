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
