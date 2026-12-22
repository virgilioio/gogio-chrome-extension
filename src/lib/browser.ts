// Gio's hands in the browser (phase 2, 2026-12-18): the pure rules behind the
// browser steps the agent asks for and the extension runs in Gio's working
// tab. Kept apart from the worker and the content script so they can be
// tested from test/browser.test.ts. The server (helper-agent) has the same
// address and page-kind rules; change both together.

export type PageKind = 'profile' | 'search' | 'recruiter' | 'gio' | 'linkedin' | 'other'

/** One browser tool call from the server. */
export interface BrowserCall {
  id: string
  name: string
  input: Record<string, unknown>
}

/** One thing on the page the model may click or type into. */
export interface PageElement {
  ref: number
  role: string
  label: string
  href: string | null
  /** A control that writes to someone (Connect, Message, Send...): never clicked, only through the send tools. */
  write: boolean
}

/** What the content script reads off the working tab. */
export interface PageState {
  url: string
  title: string
  kind: PageKind
  text: string
  elements: PageElement[]
  checkpoint: boolean
  /** On a profile: the person as Gio's reader structured them (filled by the worker). */
  person: Record<string, unknown> | null
}

/** What the extension answers for one browser call. */
export interface BrowserResult {
  id: string
  ok: boolean
  page: PageState | null
  error: string | null
  code: string | null
  /** For a click: what was clicked. For a send: sent, pending, connected, no_button, text_mismatch. */
  note: string | null
}

export const PAGE_TEXT_MAX = 14_000
export const ELEMENTS_MAX = 120
export const LABEL_MAX = 80

/** Profiles Gio may open in one conversation; the server keeps the same number (60 since 1.3.5). */
export const OPENS_PER_THREAD = 60

/** `https://www.linkedin.com/...` (Recruiter under /talent included) or `https://app.gogio.io/...`, else null. */
/**
 * Any LinkedIn address as the one LinkedIn opens (1.3.6): with or without https:// or www.,
 * on a country host (mx.linkedin.com); a profile without its query. Profiles saved from data
 * providers read "linkedin.com/in/ana", which the panel used to refuse in silence.
 */
export function linkedinUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (!t) return null
  let u: URL
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, '')}`)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const host = u.hostname.toLowerCase()
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null
  const m = /^\/in\/([^/?#]+)/.exec(u.pathname)
  if (m) return m[1] === 'me' ? null : `https://www.linkedin.com/in/${m[1]}`
  u.protocol = 'https:'
  u.hostname = 'www.linkedin.com'
  u.port = ''
  u.hash = ''
  return u.toString()
}

export function openableUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:') return null
  const host = u.hostname.toLowerCase()
  if (host === 'linkedin.com' || host === 'www.linkedin.com' || host.endsWith('.linkedin.com') || host === 'app.gogio.io') {
    u.hash = ''
    return u.toString()
  }
  return null
}

/** What kind of page an address is, from the address alone. */
export function pageKindOf(url: string | null | undefined): PageKind {
  if (!url) return 'other'
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return 'other'
  }
  const host = u.hostname.toLowerCase()
  if (host === 'app.gogio.io') return 'gio'
  if (host === 'linkedin.com' || host.endsWith('linkedin.com')) {
    if (/^\/in\/[^/]+/.test(u.pathname)) return 'profile'
    if (/^\/(talent|recruiter)\//.test(u.pathname)) return 'recruiter'
    if (/^\/search\//.test(u.pathname)) return 'search'
    return 'linkedin'
  }
  return 'other'
}

/**
 * A control that writes to someone or publishes something: Connect, Message,
 * InMail, Send, Follow, Like, Comment, Post, Share, Endorse, Accept, Withdraw,
 * Report, Block... in LinkedIn's English, Spanish and Portuguese. The generic
 * click refuses these; only the send tools, with the recruiter's word, reach
 * Connect and Message.
 */
const WRITE_WORDS = [
  // English
  'connect', 'message', 'inmail', 'send', 'follow', 'unfollow', 'like', 'celebrate', 'support', 'love', 'insightful', 'funny', 'react',
  'comment', 'reply', 'post', 'share', 'repost', 'endorse', 'recommend', 'accept', 'ignore', 'withdraw', 'invite', 'subscribe', 'report', 'block', 'remove connection', 'pending',
  'add note', 'add a note', 'send without a note', 'send invitation', 'send now', 'apply', 'easy apply', 'save', 'join', 'request',
  // Recruiter: these change a project, a pipeline or the results for everyone on the seat
  'add to project', 'add to pipeline', 'add to talent pool', 'hide', 'archive', 'unarchive',
  // Spanish
  'agregar al proyecto', 'añadir al proyecto', 'ocultar', 'archivar',
  'conectar', 'mensaje', 'enviar', 'seguir', 'dejar de seguir', 'recomendar', 'comentar', 'publicar', 'compartir', 'aceptar', 'ignorar', 'retirar', 'invitar', 'suscribir', 'denunciar', 'bloquear', 'pendiente', 'solicitar', 'guardar', 'unirse',
  // Portuguese
  'adicionar ao projeto', 'arquivar',
  'conectar-se', 'mensagem', 'enviar', 'seguir', 'deixar de seguir', 'curtir', 'comentar', 'publicar', 'compartilhar', 'aceitar', 'ignorar', 'retirar', 'convidar', 'denunciar', 'bloquear', 'pendente', 'solicitar', 'salvar',
]

const WRITE_RE = new RegExp(`(^|[^a-z\\u00e0-\\u00ff])(${WRITE_WORDS.map((w) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|')})([^a-z\\u00e0-\\u00ff]|$)`, 'i')

/**
 * A filter's own button on a search page: "Show results", "Apply current filter to show
 * results", "Apply filters". It only changes what the page shows, so on LinkedIn's people
 * search and in Recruiter it is no write, though it says "apply" (2026-12-18). A bare
 * "Apply" counts only where asked (a search page), never on a job.
 */
export function isFilterAction(label: string | null | undefined, plainApply = false): boolean {
  const t = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!t) return false
  if (/\b(show|see|view|ver|mostrar|exibir)\b.*\b(results?|resultados?)\b/.test(t)) return true
  if (/\b(apply|aplicar)\b.*\b(filters?|filtros?)\b/.test(t)) return true
  return plainApply && /^(apply|aplicar|done|listo|pronto)$/.test(t)
}

export function isWriteLabel(label: string | null | undefined, kind?: PageKind): boolean {
  const t = (label ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!t) return false
  if ((kind === 'search' || kind === 'recruiter') && isFilterAction(t, true)) return false
  // "Show all 24 messages" or "Messaging" is a place to go, not a thing that writes.
  if (/^(show|see|view|ver|mostrar|exibir)\b/.test(t) && !/\b(connect|conectar)\b/.test(t)) return false
  return WRITE_RE.test(t)
}

/** A page LinkedIn put in the way: a security check, a sign-in wall, "unusual activity". */
export function isCheckpoint(url: string | null | undefined, title: string | null | undefined, text?: string | null): boolean {
  const u = (url ?? '').toLowerCase()
  if (/linkedin\.com\/(checkpoint|authwall|uas\/login|login|signup)/.test(u)) return true
  const t = (title ?? '').toLowerCase()
  if (/security verification|security check|verificaci[oó]n de seguridad|verifica[cç][aã]o de seguran[cç]a|sign in to linkedin|iniciar sesi[oó]n|entrar no linkedin/.test(t)) return true
  const body = (text ?? '').toLowerCase().slice(0, 4000)
  return /unusual activity|actividad inusual|atividade incomum|let's do a quick security check|verify (it's|you're) (you|human)/.test(body)
}

export type PauseKind = 'action' | 'profile' | 'scroll' | 'type'

/** A human pace: how long to wait before an action, in ms. `rand` is in [0, 1). */
export function pauseFor(kind: PauseKind, rand = Math.random()): number {
  const r = Math.min(0.999, Math.max(0, rand))
  const span = (lo: number, hi: number) => Math.round(lo + (hi - lo) * r)
  if (kind === 'profile') return span(6000, 10_000)
  if (kind === 'scroll') return span(900, 1800)
  if (kind === 'type') return span(600, 1400)
  return span(1500, 4000)
}

/** The wait a call deserves before it runs: reading a profile takes longer than a scroll. */
export function pauseKindFor(call: BrowserCall, nextIsProfile: boolean): PauseKind {
  if (call.name === 'open_page') return nextIsProfile ? 'profile' : 'action'
  if (call.name === 'scroll') return 'scroll'
  if (call.name === 'type_text') return 'type'
  if (call.name === 'read_page') return 'scroll'
  return 'action'
}

/** The role the model sees for an element, from what the DOM says. */
export function roleOf(tag: string, type: string | null, role: string | null, contentEditable: boolean): string {
  const r = (role ?? '').toLowerCase()
  if (r === 'combobox' || r === 'searchbox' || r === 'textbox' || r === 'button' || r === 'link' || r === 'tab' || r === 'menuitem' || r === 'option' || r === 'checkbox' || r === 'radio' || r === 'switch') return r
  const t = tag.toLowerCase()
  const ty = (type ?? '').toLowerCase()
  if (t === 'a') return 'link'
  if (t === 'button') return 'button'
  if (t === 'select') return 'select'
  if (t === 'textarea' || contentEditable) return 'textbox'
  if (t === 'input') {
    if (ty === 'search') return 'searchbox'
    if (ty === 'checkbox') return 'checkbox'
    if (ty === 'radio') return 'radio'
    if (ty === 'submit' || ty === 'button') return 'button'
    return 'textbox'
  }
  return 'element'
}

/** The label the model reads: aria-label, else the text, else the placeholder, the title, an image's alt. */
export function elementLabel(parts: { aria?: string | null; text?: string | null; placeholder?: string | null; title?: string | null; alt?: string | null; value?: string | null }): string {
  const pick = [parts.aria, parts.text, parts.placeholder, parts.title, parts.alt, parts.value].find((v) => typeof v === 'string' && v.replace(/\s+/g, ' ').trim())
  const t = (pick ?? '').replace(/\s+/g, ' ').trim()
  return t.length > LABEL_MAX ? t.slice(0, LABEL_MAX - 1) + '\u2026' : t
}

/** What a field that writes to someone says about itself: a note, a message, a post, a comment. */
const WRITING_FIELD = /\b(note|message|messages|inmail|post|comment|reply|subject|write|mensaje|mensagem|nota|comentario|coment[aá]rio|publica|asunto|assunto|escribe|escreva)\b/

/** A filter's own field: "Add a location", "Add a company", "Add candidate job titles", "Enter keywords". */
const FILTER_FIELD = /\b(add|enter|type|agregar|añadir|introduce|ingresa|adicionar|digite|insira)\b.*\b(locations?|compan(y|ies)|titles?|job titles?|skills?|schools?|industr(y|ies)|keywords?|languages?|ubicaci[oó]n|empresas?|cargos?|habilidad(es)?|escuelas?|sectores?|localiza[cç][aã]o|compet[eê]ncias?|escolas?|idiomas?)\b|\b(location|company|job title|school|industry|skill)s? filter\b/

/** Only search boxes and a filter's own field take typing: LinkedIn's search, Recruiter's, Add a location, Keywords. */
export function isSearchField(f: { role: string; type?: string | null; placeholder?: string | null; aria?: string | null; name?: string | null; inSearchForm?: boolean; tag?: string | null }): boolean {
  const words = `${f.placeholder ?? ''} ${f.aria ?? ''} ${f.name ?? ''}`.toLowerCase().replace(/\s+/g, ' ')
  if (WRITING_FIELD.test(words)) return false
  if (f.role === 'searchbox') return true
  if (f.role === 'combobox') return true
  if (f.role !== 'textbox' && f.role !== 'select') return false
  if ((f.type ?? '').toLowerCase() === 'search') return true
  if (f.inSearchForm) return true
  if (/search|buscar|pesquisar|keywords|palabras clave|palavras-chave|filter|filtrar/.test(words)) return true
  // A filter's field, never a long text box (a note or message is a textarea or an editable area).
  if ((f.tag ?? 'input').toLowerCase() !== 'input') return false
  return FILTER_FIELD.test(words)
}

/** The live line under a running browser step. */
export function browserProgress(call: BrowserCall, phase: 'pause' | 'run' | 'read'): string {
  if (phase === 'pause') return 'Pausing, as a person would\u2026'
  if (phase === 'read') return 'Reading the page\u2026'
  switch (call.name) {
    case 'open_page':
      return 'Opening the page\u2026'
    case 'click':
      return 'Clicking\u2026'
    case 'type_text':
      return 'Typing\u2026'
    case 'scroll':
      return 'Scrolling\u2026'
    case 'send_connection':
      return 'Sending the connection request\u2026'
    case 'send_message':
      return 'Sending the message\u2026'
    case 'save_people':
      return 'Saving people\u2026'
    case 'collect_search':
      return 'Reading the search in the background\u2026'
    default:
      return 'Working in the tab\u2026'
  }
}

/** The words for a tab the panel is not looking at. */
export function workTabLine(tab: { title: string | null; url: string | null } | null, active: boolean): string | null {
  if (!tab || active) return null
  const kind = pageKindOf(tab.url)
  const where = kind === 'gio' ? 'Gio ATS' : kind === 'recruiter' ? 'LinkedIn Recruiter' : 'LinkedIn'
  return `Gio is working in another tab on ${where}`
}

/**
 * The same element as read before: labels compared without case or spacing, and a label
 * cut at the read's length still counts (2026-12-18: a click meant for a search result hit
 * "Skip to aside" after the page under it had changed).
 */
export function sameLabel(now: string, expected: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[\u2026.]+$/, '').trim()
  const a = norm(now)
  const b = norm(expected)
  if (!a || !b) return a === b
  return a === b || a.startsWith(b) || b.startsWith(a)
}

/** The brow over the page while Gio is in control. */
export const BROW_TEXT = 'Gio is working here'

// ---------- safe text (2026-12-18) ----------

/**
 * At most `max` code units, never ending in half a character: an emoji is two code
 * units, and half of one made the Claude API refuse a whole conversation.
 */
export function cutText(s: string, max: number): string {
  if (s.length <= max) return s
  let end = Math.max(0, max)
  const last = s.charCodeAt(end - 1)
  if (end > 0 && last >= 0xd800 && last <= 0xdbff) end -= 1
  return s.slice(0, end)
}

// ---------- Gio in the recruiter's own tab (2026-12-18) ----------

/**
 * Whether Gio works in the tab the recruiter is on (LinkedIn, Recruiter, Gio ATS or an empty
 * new tab) or opens one of its own in front (any other site, so an email being written is
 * never navigated away from).
 */
export function adoptsTab(url: string | null | undefined): boolean {
  const u = (url ?? '').toLowerCase()
  if (!u || u === 'about:blank' || u.startsWith('chrome://newtab') || u.startsWith('chrome://new-tab-page')) return true
  return pageKindOf(u) !== 'other'
}

/** The address to open first in a new tab Gio makes for itself, before the agent picks one. */
export const NEW_TAB_URL = 'https://www.linkedin.com/feed/'

const GIO_NAV_LABEL = /^(back|open|view|show|see|more|next|previous|prev|expand|collapse|close|go to|details|overview|tab|página|ver|abrir|volver|mostrar|siguiente|anterior)\b/i

/**
 * In Gio ATS, Gio browses: links, tabs and navigation buttons. Any other control could change
 * data (move a candidate, send an email), and those go through Gio's own actions with the
 * recruiter's say, never a click.
 */
export function gioChangesData(role: string, label: string): boolean {
  if (role === 'link' || role === 'tab' || role === 'searchbox' || role === 'combobox') return false
  if (role === 'button' || role === 'menuitem' || role === 'element') return !GIO_NAV_LABEL.test(label.trim())
  return true
}

/** The words for a Stop or a take-over, which the model reads back as the step's result. */
export const TOOK_OVER_TEXT = 'The recruiter took over the tab, so Gio paused. Wait for them to tell you to continue.'
export const STOPPED_TEXT = 'Stopped.'

// ---------- saving people in full (2026-12-18) ----------

/** One person a full save goes through: a list card's row. */
export interface SaveRow {
  key: string
  name: string
  linkedin_url: string | null
  title: string | null
  company: string | null
  location: string | null
  candidate_id: string | null
  /** Save anyway (1.5.0): the check they didn't pass, saved over by the recruiter. */
  check_id?: string | null
  override?: boolean
}

export type SaveTarget = { kind: 'job'; job_id: string; stage_id?: string | null } | { kind: 'pool' }

/** What happened to one person; the server reads the same shape. */
export interface SaveOutcome {
  key: string
  name: string
  status: 'saved' | 'already' | 'failed' | 'not_run' | 'held'
  /** stored: LinkedIn's PDF is now their resume; kept: they had one; none: no PDF came; null: nothing was opened. */
  resume: 'stored' | 'kept' | 'none' | null
  /** Why no PDF came, when none did (1.3.10): which step of LinkedIn's Save to PDF fell short. */
  resume_miss?: ResumeMiss | null
  browsed: boolean
  error: string | null
  /** held (1.5.0): the criteria check said they didn't make it, or couldn't confirm a must. */
  check?: SaveCheck | null
}

/** A check that held someone back, as the card shows it. */
export interface SaveCheck {
  id: string
  verdict: 'failed' | 'unsure'
  reason: string | null
  checks: Array<{ body: string; level: 'must' | 'prefer'; verdict: 'met' | 'not_met' | 'unknown'; evidence: string }>
}

/**
 * Where LinkedIn's Save to PDF fell short for someone (1.3.10, 2026-12-19): no More menu on
 * the profile, a More menu with no Save to PDF, no download after the click, or a download
 * Gio couldn't read back.
 */
export type ResumeMiss = 'no_more' | 'no_item' | 'no_download' | 'unreadable'

export const RESUME_MISS_TEXT: Record<ResumeMiss, string> = {
  no_more: 'no More menu on the profile',
  no_item: 'no Save to PDF in the menu',
  no_download: 'no download came',
  unreadable: 'the PDF could not be read',
}

/** The reason most people missed their PDF for, in words; null when none is known. */
export function commonMiss(outcomes: SaveOutcome[]): string | null {
  const counts = new Map<ResumeMiss, number>()
  for (const o of outcomes) if (o.resume === 'none' && o.resume_miss) counts.set(o.resume_miss, (counts.get(o.resume_miss) ?? 0) + 1)
  let best: ResumeMiss | null = null
  for (const [k, n] of counts) if (!best || n > (counts.get(best) ?? 0)) best = k
  return best ? RESUME_MISS_TEXT[best] : null
}

/** Someone not in Gio yet, with a LinkedIn profile to open. */
export function needsBrowse(row: SaveRow): boolean {
  return !row.candidate_id && !!row.linkedin_url
}

/** LinkedIn's (and Recruiter's) Save to PDF in its More menu, in English, Spanish and Portuguese. */
export const SAVE_PDF_WORDS = /^(save to pdf|save as pdf|download as pdf|download pdf|export to pdf|guardar (como|en) pdf|descargar (como |en )?pdf|salvar (como|em) pdf|baixar (como |em )?pdf)$/

/**
 * The person a full save stores: what Gio's reader took off their profile, with the
 * list row filling what it missed, and the row's profile address (the one the list
 * was built on) always.
 */
export function personForSave(row: SaveRow, read: Record<string, unknown> | null): Record<string, unknown> {
  const fromRow: Record<string, unknown> = {
    name: row.name,
    linkedin_url: row.linkedin_url,
    current_title: row.title,
    current_company: row.company,
    location: row.location,
  }
  const out: Record<string, unknown> = { ...fromRow }
  for (const [k, v] of Object.entries(read ?? {})) {
    const empty = v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)
    if (!empty) out[k] = v
  }
  if (row.linkedin_url) out.linkedin_url = row.linkedin_url
  if (typeof out.name !== 'string' || !out.name.trim()) out.name = row.name
  return out
}

/** The live line while a save runs: "Opening Ana Torres' profile · 2 of 8". */
export function saveProgressText(phase: 'open' | 'read' | 'check' | 'pdf' | 'save', name: string, i: number, n: number): string {
  const who = name.trim() || 'this person'
  const tail = n > 1 ? ` \u00b7 ${i} of ${n}` : ''
  if (phase === 'open') return `Opening ${who}'s profile${tail}`
  if (phase === 'read') return `Reading ${who}'s profile${tail}`
  if (phase === 'check') return `Checking ${who} against the criteria${tail}`
  if (phase === 'pdf') return `Getting ${who}'s resume from LinkedIn${tail}`
  return `Saving ${who}${tail}`
}

/** "Saved 5 to Head of Design · 1 already there · 2 without a resume · 1 could not be saved". */
export function saveSummaryText(outcomes: SaveOutcome[], label: string): string {
  const count = (f: (o: SaveOutcome) => boolean) => outcomes.filter(f).length
  const saved = count((o) => o.status === 'saved')
  const already = count((o) => o.status === 'already')
  const failed = count((o) => o.status === 'failed')
  const notRun = count((o) => o.status === 'not_run')
  const held = count((o) => o.status === 'held')
  const noResume = count((o) => (o.status === 'saved' || o.status === 'already') && o.resume === 'none')
  const bits: string[] = []
  if (saved) bits.push(`Saved ${saved} to ${label}`)
  if (already) bits.push(`${already} already there`)
  if (held) bits.push(`${held} didn\u2019t make it`)
  const why = noResume ? commonMiss(outcomes) : null
  if (noResume) bits.push(`${noResume} without a resume${why ? ` (${why})` : ''}`)
  if (failed) bits.push(`${failed} could not be saved`)
  if (notRun) bits.push(`${notRun} not reached`)
  return bits.length ? bits.join(' \u00b7 ') : `Nothing saved to ${label}`
}

// ---------- a whole search in one step, in Gio's background tab (1.3.5, 2026-12-19) ----------
// The server's collect_search: the extension turns a LinkedIn people search's pages in Gio's
// own tab (a tab group named Gio, beside the recruiter's) and reads the people off each one.
// Searching with filters and sending stay in the recruiter's tab, in sight.

/** The tab group Gio's background tab sits in. */
export const GIO_GROUP_TITLE = 'Gio'

/** Pages one collect reads at most; the server asks for 1 to 5. */
export const COLLECT_PAGES_MAX = 5

/** Page n of a LinkedIn people search: its address with `page` set (page 1 has none). */
export function searchPageUrl(base: string, n: number): string | null {
  let u: URL
  try {
    u = new URL(base)
  } catch {
    return null
  }
  if (!/(^|\.)linkedin\.com$/.test(u.hostname) || !/^\/search\/results\/people\/?$/.test(u.pathname)) return null
  if (n > 1) u.searchParams.set('page', String(Math.floor(n)))
  else u.searchParams.delete('page')
  u.hash = ''
  return u.toString()
}

/** A profile address cleaned to https://www.linkedin.com/in/slug, or null (search links, Recruiter, other sites). */
export function profileAddress(raw: string | null | undefined): string | null {
  if (!raw) return null
  try {
    const u = new URL(raw, 'https://www.linkedin.com')
    if (!/(^|\.)linkedin\.com$/.test(u.hostname)) return null
    const m = /^\/in\/([^/?#]+)/.exec(u.pathname)
    if (!m || m[1] === 'me') return null
    return `https://www.linkedin.com/in/${m[1]}`
  } catch {
    return null
  }
}

/** A result's name as LinkedIn draws it, without "View ... profile", the degree or a status badge. */
export function resultName(raw: string | null | undefined): string | null {
  let t = (raw ?? '').replace(/\s+/g, ' ').trim()
  t = t.replace(/^(view|ver|visualizar)\s+(el\s+perfil\s+de\s+|o\s+perfil\s+de\s+)?/i, '')
  t = t.replace(/[\u2019']s\s+profile$/i, '').replace(/\s+profile$/i, '')
  t = t.replace(/\s*[\u2022\u00b7]\s*(1st|2nd|3rd\+?|1\.?\u00ba|2\.?\u00ba|3\.?\u00ba|1er|2\.?o|3er|3\.?o\+?)\b.*$/i, '')
  t = t.replace(/\s*(1st|2nd|3rd\+?)\s*degree connection.*$/i, '')
  t = t.trim()
  if (!t || /^linkedin member$|^miembro de linkedin$|^membro do linkedin$/i.test(t)) return null
  return t.length > 120 ? t.slice(0, 120) : t
}

const NOISE_LINE = [
  /^[\u2022\u00b7]?\s*(1st|2nd|3rd\+?|1\.?\u00ba|2\.?\u00ba|3\.?\u00ba|1er|3er)\s*$/i,
  /degree connection|conexi[o\u00f3]n de (1er|2\.?\u00ba|3er)|grau/i,
  /^(view|ver|visualizar)\b.*(profile|perfil)/i,
  /^(connect|message|follow|following|pending|conectar|mensaje|enviar mensaje|seguir|siguiendo|pendiente|mensagem|seguindo|pendente|inmail|save|guardar|salvar)$/i,
  /mutual connection|other mutual|contactos? en com[u\u00fa]n|conexi[o\u00f3]n(es)? en com[u\u00fa]n|conex[o\u00f5]es em comum/i,
  /^status is|^estado:|^status:/i,
  /\bfollowers?$|seguidores$/i,
  /^(premium|open to work|hiring|disponible para trabajar|contratando)$/i,
]

/** The lines under a result's name: its headline, place and the line LinkedIn adds (Current:, Past:, Skills:...). */
export function resultDetails(name: string, lines: string[]): { title: string | null; location: string | null; snippet: string | null } {
  const key = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
  const n = key(name)
  const kept: string[] = []
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line || line.length < 2) continue
    const k = key(line)
    if (k === n || k.startsWith(`${n} `) || resultName(line) === name) continue
    if (NOISE_LINE.some((re) => re.test(line))) continue
    if (kept.some((x) => key(x) === k)) continue
    kept.push(line.length > 160 ? line.slice(0, 160) : line)
  }
  const labelled = /^(current|past|summary|skills|actual|anterior|resumen|aptitudes|atual|passado|resumo|compet[e\u00ea]ncias)\s*:/i
  const snippetAt = kept.findIndex((l) => labelled.test(l))
  const plain = kept.filter((_, i) => i !== snippetAt)
  return {
    title: plain[0] ?? null,
    location: plain[1] ?? null,
    snippet: snippetAt >= 0 ? kept[snippetAt] : (plain[2] ?? null),
  }
}

/** One person read off a search page, as the server's collect_search takes them. */
export interface CollectedPerson {
  name: string
  linkedin_url: string
  title: string | null
  location: string | null
  snippet: string | null
}

/** "Reading page 2 of 3 in the background · 14 people so far". */
export function collectProgressText(page: number, pages: number, found: number): string {
  const head = pages > 1 ? `Reading page ${page} of ${pages} of the search in the background` : 'Reading the search in the background'
  return found ? `${head} \u00b7 ${found} ${found === 1 ? 'person' : 'people'} so far` : head
}

/** People from several pages, each once, in the order the search showed them. */
export function mergePeople(into: CollectedPerson[], more: CollectedPerson[], max = 50): CollectedPerson[] {
  const seen = new Set(into.map((p) => p.linkedin_url))
  const out = [...into]
  for (const p of more) {
    if (out.length >= max) break
    if (seen.has(p.linkedin_url)) continue
    seen.add(p.linkedin_url)
    out.push(p)
  }
  return out
}
