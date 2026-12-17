// The ATS hands the extension back to Chrome at
// https://<id>.chromiumapp.org/provider_cb#token_hash=...
// The hash never reaches a server; Chrome gives the whole URL to the worker.
// Pure, so it can be tested without Chrome.

export interface Handoff {
  /** One-time code that opens the extension's own session (chrome-extension-session). */
  tokenHash: string | null
  /** The browser session's access token: what the old extension used. Kept for one release. */
  accessToken: string | null
}

export function parseHandoff(redirectUrl: string): Handoff {
  try {
    const hash = new URL(redirectUrl).hash
    if (!hash || hash.length <= 1) return { tokenHash: null, accessToken: null }
    const params = new URLSearchParams(hash.slice(1))
    return {
      tokenHash: params.get('token_hash') || null,
      accessToken: params.get('token') || null,
    }
  } catch {
    return { tokenHash: null, accessToken: null }
  }
}
