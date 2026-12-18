/** What LinkedIn page this is, if any. */
export type PageKind = 'linkedin_profile' | 'linkedin_other' | 'gio' | 'other' | 'none'

export function pageKind(url: string | null): PageKind {
  if (!url) return 'none'
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return /^\/in\/[^/]+\/?/.test(u.pathname) ? 'linkedin_profile' : 'linkedin_other'
    }
    if (host === 'app.gogio.io') return 'gio'
    return 'other'
  } catch {
    return 'none'
  }
}
