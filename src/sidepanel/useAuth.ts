import { useCallback, useEffect, useState } from 'react'
import { AUTH_CHANGED, askWorker, type AuthState } from '@/lib/messages'

export type PanelAuth =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | ({ kind: 'ready' } & AuthState)

export function useAuth() {
  const [auth, setAuth] = useState<PanelAuth>({ kind: 'loading' })
  const [signingIn, setSigningIn] = useState(false)
  const [signInError, setSignInError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setAuth({ kind: 'loading' })
    const res = await askWorker<AuthState>({ type: 'auth.status' })
    setAuth(res.ok ? { kind: 'ready', ...res.data } : { kind: 'error', message: res.error })
  }, [])

  useEffect(() => {
    void refresh()
    const onMessage = (message: { type?: string; state?: AuthState }) => {
      if (message?.type === AUTH_CHANGED && message.state) setAuth({ kind: 'ready', ...message.state })
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => chrome.runtime.onMessage.removeListener(onMessage)
  }, [refresh])

  const signIn = useCallback(async () => {
    setSigningIn(true)
    setSignInError(null)
    const res = await askWorker<AuthState>({ type: 'auth.signIn' })
    setSigningIn(false)
    if (res.ok) setAuth({ kind: 'ready', ...res.data })
    else if (res.code !== 'cancelled') setSignInError(res.error)
  }, [])

  const signOut = useCallback(async () => {
    const res = await askWorker<AuthState>({ type: 'auth.signOut' })
    if (res.ok) setAuth({ kind: 'ready', ...res.data })
  }, [])

  return { auth, signingIn, signInError, signIn, signOut, refresh }
}
