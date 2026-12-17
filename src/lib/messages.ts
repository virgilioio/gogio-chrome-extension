// Everything the side panel asks the service worker, and what comes back.
// The worker is the only place that holds the session; the panel never sees
// a token, it only asks for work to be done.

export interface SignedIn {
  email: string
  userId: string
  tenantId: string | null
  tenantName: string | null
}

export type AuthState =
  | { status: 'signed_out' }
  | { status: 'signed_in'; me: SignedIn }
  /** Signed in, but Gio refused the gateway (no seat, no workspace): the reason, in Gio's words. */
  | { status: 'refused'; email: string; reason: string }

export type WorkerRequest =
  | { type: 'auth.status' }
  | { type: 'auth.signIn' }
  | { type: 'auth.signOut' }
  | { type: 'api'; action: string; method?: 'GET' | 'POST'; params?: Record<string, string>; body?: unknown }

export type WorkerResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: 'cancelled' | 'unauthorized' | 'refused' | 'network' }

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
