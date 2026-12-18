// What the content script reads off a LinkedIn profile page: text, never
// selectors. LinkedIn's section anchors (#about, #experience, ...) have been
// stable for years while its class names change weekly, so the reader finds
// each section by its anchor and takes the section's visible text. The model
// on Gio's side turns that text into a person.

export const PAGE_TEXT_LIMIT = 16_000

/** The sections worth reading, in the order the model gets them. */
export const PROFILE_SECTIONS = [
  'about',
  'experience',
  'education',
  'licenses_and_certifications',
  'skills',
  'languages',
  'projects',
  'volunteering_experience',
  'honors_and_awards',
] as const

/**
 * A "...more" fold inside About or an Experience entry, in LinkedIn's
 * languages. Only these are opened before a read, and only inside the sections
 * Gio reads: the "...more" on a post preview in the Activity section opens the
 * post itself, which once took the page away mid-read (Allan, 2026-12-18).
 */
export function isFoldLabel(label: string | null | undefined): boolean {
  const t = (label ?? '').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 24) return false
  return /^[\s\u2026.]*(more|ver m\u00e1s|ver mais|m\u00e1s|mais)$/i.test(t)
}

/** Under this many characters a read is a page still rendering, not a profile. */
export const MIN_PAGE_TEXT = 40

export interface PageRead {
  url: string
  title: string
  text: string
  /** Which sections were found, for the panel's "read" line and for tests. */
  sections: string[]
}

/** One text out of the pieces, each under a heading the model can key on. */
export function assembleText(parts: Array<{ heading: string; text: string | null | undefined }>, limit = PAGE_TEXT_LIMIT): string {
  const out: string[] = []
  for (const p of parts) {
    const t = clean(p.text)
    if (!t) continue
    out.push(`## ${p.heading}\n${t}`)
  }
  const joined = out.join('\n\n')
  return joined.length > limit ? joined.slice(0, limit) : joined
}

/** Collapses the whitespace LinkedIn's layout leaves behind. */
export function clean(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** LinkedIn repeats every line for screen readers ("Clera\nClera"); drop the echo. */
export function dropEchoedLines(text: string): string {
  const lines = text.split('\n')
  const out: string[] = []
  for (const line of lines) {
    if (out.length && out[out.length - 1] === line && line.trim() !== '') continue
    out.push(line)
  }
  return out.join('\n')
}

/** The tab title without LinkedIn's suffix: "Priya Raman | LinkedIn" -> "Priya Raman". */
export function titleName(title: string | null | undefined): string | null {
  const t = (title ?? '').replace(/\s*[|–-]\s*LinkedIn\s*$/i, '').replace(/^\(\d+\)\s*/, '').trim()
  return t || null
}

/** `https://www.linkedin.com/in/<slug>/` for the tab's address, else null. */
export function profileKey(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null
    const m = u.pathname.match(/^\/in\/([^/?#]+)/)
    if (!m) return null
    return `https://www.linkedin.com/in/${decodeURIComponent(m[1])}/`
  } catch {
    return null
  }
}
