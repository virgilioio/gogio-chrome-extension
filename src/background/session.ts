// The extension's own Gio session, kept by the service worker.
//
// Signing in: Chrome opens app.gogio.io/chrome-oauth/start in a sign-in
// window; once the person is signed in there, the ATS asks Supabase for a
// one-time code (chrome-extension-session) and sends Chrome back to the
// extension's callback address with it in the hash. The worker trades the
// code for a session of its own (verifyOtp), so the extension and the browser
// tab never share a refresh token: refreshing one can't sign the other out.
//
// Staying signed in: supabase-js refreshes the session on demand from
// chrome.storage (getSession), which works across the worker sleeping.
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL, OAUTH_START_URL } from '@/lib/config'
import { chromeStorage } from '@/lib/chromeStorage'
import { parseHandoff } from '@/lib/oauthRedirect'

let client: SupabaseClient | null = null

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: chromeStorage,
        storageKey: 'gio.session',
        persistSession: true,
        // The worker sleeps, so a timer can't be relied on: getSession()
        // refreshes an expired token when it's asked for.
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  }
  return client
}

export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.')
  }
}

/** The current session, refreshed if it had expired; null when signed out. */
export async function currentSession(): Promise<Session | null> {
  const { data, error } = await supabase().auth.getSession()
  if (error) {
    console.warn('[Gio] getSession failed:', error.message)
    return null
  }
  return data.session
}

function launchSignIn(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (redirectUrl) => {
      const err = chrome.runtime.lastError
      if (err || !redirectUrl) {
        const text = (err?.message || '').toLowerCase()
        // Chrome says "The user did not approve access." when the window is closed.
        if (!redirectUrl || text.includes('approve') || text.includes('cancel') || text.includes('closed')) {
          reject(new SignInCancelled())
        } else {
          reject(new Error(err?.message || 'Sign-in did not finish.'))
        }
        return
      }
      resolve(redirectUrl)
    })
  })
}

/** Opens the sign-in window and, when it comes back, opens the extension's session. */
export async function signIn(): Promise<Session> {
  const redirectUri = chrome.identity.getRedirectURL('provider_cb')
  const url = `${OAUTH_START_URL}?redirect_uri=${encodeURIComponent(redirectUri)}&v=2`
  const redirectUrl = await launchSignIn(url)
  const { tokenHash } = parseHandoff(redirectUrl)
  if (!tokenHash) {
    throw new Error('Gio did not hand over a sign-in code. Update Gio ATS and try again.')
  }
  const { data, error } = await supabase().auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
  if (error || !data.session) {
    throw new Error(error?.message || 'The sign-in code was not accepted.')
  }
  return data.session
}

export async function signOut(): Promise<void> {
  // Local only: the browser tab's own session at app.gogio.io is a different one.
  await supabase().auth.signOut({ scope: 'local' })
}
