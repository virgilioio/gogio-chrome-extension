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

/** Profiles Gio may open in one conversation; the server keeps the same number. */
export const OPENS_PER_THREAD = 25

/** `https://www.linkedin.com/...` (Recruiter under /talent included) or `https://app.gogio.io/...`, else null. */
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
}

export type SaveTarget = { kind: 'job'; job_id: string; stage_id?: string | null } | { kind: 'pool' }

/** What happened to one person; the server reads the same shape. */
export interface SaveOutcome {
  key: string
  name: string
  status: 'saved' | 'already' | 'failed' | 'not_run'
  /** stored: LinkedIn's PDF is now their resume; kept: they had one; none: no PDF came; null: nothing was opened. */
  resume: 'stored' | 'kept' | 'none' | null
  browsed: boolean
  error: string | null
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
export function saveProgressText(phase: 'open' | 'read' | 'pdf' | 'save', name: string, i: number, n: number): string {
  const who = name.trim() || 'this person'
  const tail = n > 1 ? ` \u00b7 ${i} of ${n}` : ''
  if (phase === 'open') return `Opening ${who}'s profile${tail}`
  if (phase === 'read') return `Reading ${who}'s profile${tail}`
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
  const noResume = count((o) => (o.status === 'saved' || o.status === 'already') && o.resume === 'none')
  const bits: string[] = []
  if (saved) bits.push(`Saved ${saved} to ${label}`)
  if (already) bits.push(`${already} already there`)
  if (noResume) bits.push(`${noResume} without a resume`)
  if (failed) bits.push(`${failed} could not be saved`)
  if (notRun) bits.push(`${notRun} not reached`)
  return bits.length ? bits.join(' \u00b7 ') : `Nothing saved to ${label}`
}
