// Gio's service worker: holds the session, answers the side panel, calls Gio.
import { GATEWAY_URL, SUPABASE_ANON_KEY } from '@/lib/config'
import { AUTH_CHANGED, type AuthState, type SignedIn, type WorkerRequest, type WorkerResponse } from '@/lib/messages'
import { currentSession, signIn, signOut, SignInCancelled, supabase } from './session'

// The toolbar icon opens the side panel (no popup).
chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
})
// Also on every worker start: the behaviour is per-profile state Chrome keeps, but
// setting it again is harmless and covers a profile where onInstalled never ran.
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })

/** What the gateway says about the signed-in person (chrome-api-gateway?action=me). */
interface MeResponse {
  user_id: string
  email: string
  tenant_id: string | null
  tenant_name: string | null
}

interface GatewayCall {
  action: string
  method?: 'GET' | 'POST'
  params?: Record<string, string>
  body?: unknown
}

class GatewayError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function callGateway<T>(call: GatewayCall): Promise<T> {
  const session = await currentSession()
  if (!session) throw new GatewayError('Not signed in.', 401)
  const params = new URLSearchParams({ action: call.action, ...(call.params ?? {}) })
  const res = await fetch(`${GATEWAY_URL}?${params.toString()}`, {
    method: call.method ?? (call.body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: call.body ? JSON.stringify(call.body) : undefined,
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Gio answered ${res.status}.`
    throw new GatewayError(message, res.status)
  }
  return data as T
}

async function authState(): Promise<AuthState> {
  const session = await currentSession()
  if (!session) return { status: 'signed_out' }
  const email = session.user.email ?? ''
  try {
    const me = await callGateway<MeResponse>({ action: 'me' })
    const signedIn: SignedIn = {
      email: me.email || email,
      userId: me.user_id,
      tenantId: me.tenant_id ?? null,
      tenantName: me.tenant_name ?? null,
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

function broadcast(state: AuthState) {
  // No listener open is fine; sendMessage rejects then, and we ignore it.
  chrome.runtime.sendMessage({ type: AUTH_CHANGED, state }).catch(() => undefined)
}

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
      broadcast(state)
      return { ok: true, data: state }
    }
    case 'auth.signOut': {
      await signOut()
      const state: AuthState = { status: 'signed_out' }
      broadcast(state)
      return { ok: true, data: state }
    }
    case 'api': {
      try {
        const data = await callGateway({ action: request.action, method: request.method, params: request.params, body: request.body })
        return { ok: true, data }
      } catch (err) {
        if (err instanceof GatewayError) {
          const code = err.status === 401 ? 'unauthorized' : err.status === 403 ? 'refused' : undefined
          return { ok: false, error: err.message, code }
        }
        throw err
      }
    }
    default:
      return { ok: false, error: 'Unknown request.' }
  }
}

chrome.runtime.onMessage.addListener((message: WorkerRequest | { type: string }, _sender, sendResponse) => {
  if (!message || typeof message !== 'object' || !('type' in message)) return false
  if (message.type === AUTH_CHANGED) return false // our own broadcast, echoed back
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
