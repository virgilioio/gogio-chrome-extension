// The conversation with Gio (the chat shell, 2026-12-18): what a thread looks
// like to the panel and the words around it. The server (helper-agent) owns
// the thread; the panel shows its turns and steps, answers its questions,
// saves its lists and reads its replies.
import type { CandidateView, JobLine, JobOption, LinkedinPerson } from './api.ts'
import { RESUME_MISS_TEXT, type BrowserCall, type SaveOutcome, type SaveRow } from './browser.ts'
import { pageKind, type PageKind } from './pageKind.ts'

export type RunStatus = 'running' | 'waiting' | 'done' | 'stopped' | 'failed'
/** browser: a step the extension runs in Gio's working tab; send: a connection request or message. */
export type StepKind = 'tool' | 'note' | 'ask' | 'report' | 'list' | 'browser' | 'send' | 'plan'
export type StepState = 'running' | 'done' | 'failed' | 'waiting' | 'answered'

export interface ListRow {
  key: string
  name: string
  title: string | null
  company: string | null
  location: string | null
  lane: string | null
  candidate_id: string | null
  linkedin_url: string | null
  match_score: number | null
  country?: string | null
  /** false when the person is known to be outside the search's places. */
  in_place?: boolean | null
  /** Already in the list's job (1.3.6, page lists). */
  in_job?: boolean | null
  /** The search's criteria checked against the row (1.5.0): one line each. */
  checks?: RowCheck[] | null
  /** Why they didn't make it: a must the row itself shows unmet. */
  out?: string | null
}

export type CheckVerdict = 'met' | 'not_met' | 'unknown'

export interface RowCheck {
  body: string
  level: 'must' | 'prefer'
  verdict: CheckVerdict
  evidence: string
}

export interface ListPick {
  key: string
  why: string | null
}

export interface ListData {
  project_id: string
  name: string
  url: string
  counts: { gio: number; pdl: number; apollo: number; total: number; outside?: number }
  rows: ListRow[]
  title: string | null
  picks: ListPick[] | null
  /** The job the search is for, when it is one job's own search. */
  job?: { id: string; title: string; job_code: string | null } | null
  /** The countries the search is for. */
  places?: string[]
  /** Where the rows came from: a Gio Find search, or a LinkedIn page Gio read. */
  source?: 'find' | 'page'
  /** For people read off a page: the filters the search ran with ("2nd · Mexico City · Past: Rappi"). */
  filters?: string | null
}

export interface Step {
  id: string
  kind: StepKind
  label: string
  detail: string | null
  state: StepState
  at: string
  turn: number
  data?: ListData
  /** People Gio saved in this step: the "added to Gio ATS" toast. */
  added?: StepAdded
  /** What this step changed in Gio ATS, for its Undo (1.4.0). */
  undo?: StepUndo
  /** Undo was pressed and went through. */
  undone?: boolean
}

/** The server's record of what a step changed in Gio ATS; the panel only reads its kind and names. */
export type StepUndo =
  | { kind: 'move'; job_id: string; items: Array<{ candidate_id: string; name: string }> }
  | { kind: 'reject'; job_id: string; items: Array<{ candidate_id: string; name: string }> }
  | { kind: 'comment'; ids: string[] }
  | { kind: 'tag'; tag_id: string; tag: string; candidate_ids: string[] }

export interface StepAdded {
  count: number
  names: string[]
  /** The job's title, or "Talent pool". */
  label: string
  job_id: string | null
}

export interface TurnJob {
  id: string
  title: string
  job_code: string | null
  /** A Find search tagged with @ (2026-12-19); a job when left out. */
  kind?: 'search'
}

/** A message's tags as the server takes them: jobs and Find searches apart. */
export function tagIds(tags: TurnJob[]): { jobIds: string[]; searchIds: string[] } {
  return {
    jobIds: tags.filter((t) => t.kind !== 'search').map((t) => t.id),
    searchIds: tags.filter((t) => t.kind === 'search').map((t) => t.id),
  }
}

export interface Turn {
  n: number
  text: string
  jobs: TurnJob[]
  at: string
  reply: string | null
}

export interface AgentQuestion {
  kind: 'ask'
  id: string
  question: string
  detail: string | null
  permission: 'add' | 'credits' | 'send' | 'none'
  count: number | null
  /** A choice instead of yes/no: the rows to pick from, Gio's recommendation first. */
  options?: AskOption[] | null
  /** A last row that lets you write your own ("Another job..."). */
  other_label?: string | null
}

export interface AskOption {
  label: string
  detail: string | null
  value: string | null
  recommended: boolean
}

/** The step's line once you answered: Yes, No, or the row you picked (as the server writes it). */
export function answerWord(q: AgentQuestion, yes: boolean, choice: number | null): string {
  const picked = q.options && choice != null ? q.options[choice] : null
  if (picked) return `Chose: ${picked.label}`
  return yes ? 'Yes' : 'No'
}

/** Asks the composer to start writing with this text (the choice card's "Another job..."). */
export const COMPOSE_EVENT = 'gio-compose'

/** Browser steps the extension has to run in Gio's working tab, then answer through `step`. */
export interface PendingBrowser {
  kind: 'browser'
  calls: BrowserCall[]
}

/** A connection request or message waiting for your word: the card with the draft. */
export interface PendingSend {
  kind: 'send'
  id: string
  action: 'connect' | 'message'
  person_name: string | null
  linkedin_url: string | null
  text: string
  /** The longest the note can be: this account's LinkedIn box (300 with Premium, 200 without), or a message's. */
  max: number
  /** The template version Gio drafted with ("Version C · Link to Motive's market"). */
  version?: string | null
}

export type RejectEmail = 'soon' | 'morning' | 'none'

/** A rejection waiting for your word (1.4.0): who, why and the email, all yours to change. */
export interface PendingReject {
  kind: 'reject'
  id: string
  job_id: string
  job_title: string | null
  people: Array<{ candidate_id: string; name: string; email: string | null; stage_name: string | null; upcoming_interviews: number }>
  skipped: Array<{ name: string; why: string }>
  reasons: Array<{ id: string; name: string }>
  templates: Array<{ id: string; name: string; subject: string | null; reason_id: string | null }>
  reason_id: string | null
  template_id: string | null
  email: RejectEmail
  note: string | null
  /** Who the email goes from; null when nobody can send it (the card offers no email). */
  sender: string | null
  morning_at: string | null
}

/** What Reject sends back: only what the card offered. */
export interface RejectAnswer {
  candidate_ids: string[]
  reason_id: string
  template_id: string | null
  email: RejectEmail
  note: string | null
}

/** One line on the "What Gio will check" card (1.5.0). */
export interface CardCriterion {
  key: string
  id: string | null
  scope: 'playbook' | 'job' | 'new'
  body: string
  level: 'must' | 'prefer'
  on: boolean
  editable: boolean
}

/** The criteria a search will be checked against, waiting for your OK. */
export interface PendingCriteria {
  kind: 'criteria'
  id: string
  job_id: string | null
  job_title: string | null
  items: CardCriterion[]
  can_add: boolean
}

/** A line as you left it on the card; your own lines have keys starting own_. */
export interface CriteriaLine {
  key: string
  body: string
  level: 'must' | 'prefer'
  on: boolean
  removed: boolean
  /** Where it came from, for the card only. */
  scope: CardCriterion['scope'] | 'own'
  editable: boolean
}

export type PendingView = AgentQuestion | PendingBrowser | PendingSend | PendingReject | PendingCriteria

export interface RunView {
  id: string
  title: string
  goal: string
  status: RunStatus
  turns: Turn[]
  steps: Step[]
  pending: PendingView | null
  report: string | null
  error: string | null
  usage: { turns: number; tokens: number; adds: number; lookups: number; opens?: number; connects?: number; messages?: number }
  created_at: string
  updated_at: string | null
  finished_at: string | null
}

export interface ThreadSummary {
  id: string
  title: string
  status: RunStatus
  messages: number
  created_at: string
  updated_at: string | null
}

export interface AgentResponse {
  run: RunView
  continue: boolean
  /** How many queued messages the server took with this call (2026-12-22). */
  queued_taken?: number
}

export interface ThreadListResponse {
  threads: ThreadSummary[]
  left: number
}

// ---------- the page, as the server hears it ----------

export type PageNowKind = 'profile' | 'search' | 'linkedin' | 'gio' | 'other' | 'none'

export function pageNowKind(url: string | null): PageNowKind {
  const kind: PageKind = pageKind(url)
  if (kind === 'linkedin_profile') return 'profile'
  if (kind === 'linkedin_other') {
    try {
      return new URL(url ?? '').pathname.startsWith('/search/') ? 'search' : 'linkedin'
    } catch {
      return 'linkedin'
    }
  }
  if (kind === 'gio') return 'gio'
  if (kind === 'other') return 'other'
  return 'none'
}

/** "designer mexico": the words of a LinkedIn search, from its address. */
export function searchWords(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const q = u.searchParams.get('keywords') ?? u.searchParams.get('q')
    return q && q.trim() ? q.trim().slice(0, 80) : null
  } catch {
    return null
  }
}

/** What goes with every message: the profile read, who they are in Gio, what kind of page. */
export function pageContext(url: string | null, title: string | null, person: LinkedinPerson | null, candidate: CandidateView | null): Record<string, unknown> {
  const kind = pageNowKind(url)
  const ctx: Record<string, unknown> = { page_kind: kind }
  if (person) ctx.person = person
  if (candidate) ctx.candidate_id = candidate.id
  if (kind === 'profile' && url) ctx.linkedin_url = url
  // On Gio ATS the address names the job and candidate in front of you (1.4.0).
  if (kind === 'gio' && url) ctx.page_url = url.slice(0, 400)
  const words = kind === 'search' ? searchWords(url) : null
  if (words) ctx.page_title = words
  else if (title && kind !== 'profile') ctx.page_title = title.replace(/\s*[|–-]\s*LinkedIn\s*$/i, '').slice(0, 120)
  return ctx
}

// ---------- the strip ----------

/** The one chip on a profile: where they are in Gio, or not yet. */
export function stripChip(lookup: 'looking' | 'error' | 'ready', candidate: CandidateView | null): { text: string; tone: 'muted' | 'in' | 'out' } {
  if (lookup === 'looking') return { text: 'Checking Gio\u2026', tone: 'muted' }
  if (lookup === 'error') return { text: 'Could not check Gio', tone: 'muted' }
  if (!candidate) return { text: 'Not in Gio yet', tone: 'out' }
  const live = candidate.jobs.filter((j) => (j.status ?? 'active') === 'active' && j.job_status !== 'closed')
  const job: JobLine | undefined = live[0] ?? candidate.jobs[0]
  if (!job) return { text: 'In Gio \u00b7 talent pool', tone: 'in' }
  if (candidate.jobs.length > 1) return { text: `In Gio \u00b7 ${candidate.jobs.length} jobs`, tone: 'in' }
  const bits = ['In Gio', `${job.job_title}${job.job_code ? ` (${job.job_code})` : ''}`]
  const state = statusWord(job.status) ?? job.stage_name
  if (state) bits.push(state)
  if (job.fit_state === 'queued') bits.push('Gio Fit scoring')
  else if (job.fit_score != null) bits.push(`Gio Fit ${job.fit_score}`)
  return { text: bits.join(' \u00b7 '), tone: 'in' }
}

export function statusWord(s: string | null): string | null {
  switch ((s ?? '').toLowerCase()) {
    case 'rejected':
      return 'Rejected'
    case 'withdrawn':
      return 'Withdrawn'
    case 'hired':
      return 'Hired'
    case 'offer':
      return 'Offer'
    default:
      return null
  }
}

/** The strip's line off a profile: the page in a few words. */
export function pageLine(url: string | null, title: string | null): string {
  const kind = pageNowKind(url)
  if (kind === 'search') {
    const words = searchWords(url)
    return words ? `LinkedIn search \u00b7 ${words}` : 'LinkedIn search'
  }
  if (kind === 'linkedin') {
    const t = (title ?? '').replace(/^\(\d+\)\s*/, '').replace(/\s*[|–-]\s*LinkedIn\s*$/i, '').trim()
    return t && t.toLowerCase() !== 'linkedin' ? `LinkedIn \u00b7 ${t.slice(0, 60)}` : 'LinkedIn'
  }
  if (kind === 'gio') return 'Gio ATS'
  if (kind === 'other') {
    try {
      return new URL(url ?? '').hostname.replace(/^www\./, '')
    } catch {
      return 'This page'
    }
  }
  return 'No page open'
}

// ---------- @job tags ----------

/** The text after an "@" the caret is in, when it opens a tag; null otherwise. */
export function tagQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const at = before.lastIndexOf('@')
  if (at < 0) return null
  if (at > 0 && !/\s/.test(before[at - 1])) return null
  const query = before.slice(at + 1)
  if (/\n/.test(query) || query.length > 60) return null
  return { start: at, query }
}

/** Open jobs that match what was typed after the "@": title, client or Job ID. */
export function filterJobs(jobs: JobOption[], query: string, limit = 8): JobOption[] {
  const q = query.trim().toLowerCase()
  const list = !q
    ? jobs
    : jobs.filter((j) => `${j.title} ${j.client ?? ''} ${j.job_code ?? ''}`.toLowerCase().includes(q))
  return list.slice(0, limit)
}

/** A Find search the recruiter may open, as chrome-extension-api's searches lists it (2026-12-19). */
export interface SearchOption {
  id: string
  name: string
  job: { id: string; title: string | null; job_code: string | null } | null
  mine: boolean
  updated_at: string | null
}

/** Searches that match what was typed after the "@": name, job or Job ID; theirs first. */
export function filterSearches(searches: SearchOption[], query: string, limit = 5): SearchOption[] {
  const q = query.trim().toLowerCase()
  const list = !q
    ? searches
    : searches.filter((s) => `${s.name} ${s.job?.title ?? ''} ${s.job?.job_code ?? ''}`.toLowerCase().includes(q))
  return [...list.filter((s) => s.mine), ...list.filter((s) => !s.mine)].slice(0, limit)
}

/** A search's second line in the picker: its job, else that it has none, and when it last changed. */
export function searchLine(s: SearchOption): string {
  const job = s.job ? [s.job.title, s.job.job_code].filter(Boolean).join(' \u00b7 ') : 'No job'
  return s.updated_at ? `${job} \u00b7 ${whenText(s.updated_at)}` : job
}

/** The search as a tag on a message: chips like a job's, sent apart. */
export function searchTag(s: SearchOption): TurnJob {
  return { id: s.id, title: s.name, job_code: null, kind: 'search' }
}

export function tagText(job: Pick<JobOption, 'title'>): string {
  return `@${job.title}`
}

/** Puts the tag in place of "@query" and says where the caret goes. */
export function insertTag(text: string, start: number, caret: number, job: Pick<JobOption, 'title'>): { text: string; caret: number } {
  const tag = tagText(job) + ' '
  const next = text.slice(0, start) + tag + text.slice(caret)
  return { text: next, caret: start + tag.length }
}

/** The tags still in the text when it's sent (a tag typed over is gone). */
export function tagsInText(text: string, tags: TurnJob[]): TurnJob[] {
  const seen = new Set<string>()
  return tags.filter((t) => {
    if (seen.has(t.id) || !text.includes(`@${t.title}`)) return false
    seen.add(t.id)
    return true
  })
}

/** The message as plain text, tags kept as "@Title". */
export function sendText(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').trim()
}

export interface TagSegment {
  text: string
  tag: boolean
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The text split into plain parts and tags ("@Title" at a word start), so a
 * tag can be drawn in blue in the box and in a sent bubble. Longest title
 * first, so "@Senior Android Engineer" is never cut at "@Senior Android".
 */
export function tagSegments(text: string, tags: Array<Pick<TurnJob, 'title'>>): TagSegment[] {
  const titles = [...new Set(tags.map((t) => t.title).filter(Boolean))].sort((a, b) => b.length - a.length)
  if (!text || !titles.length) return text ? [{ text, tag: false }] : []
  const re = new RegExp(`(^|\\s)(@(?:${titles.map(escapeRe).join('|')}))`, 'g')
  const out: TagSegment[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const at = (m.index ?? 0) + m[1].length
    if (at > last) out.push({ text: text.slice(last, at), tag: false })
    out.push({ text: m[2], tag: true })
    last = at + m[2].length
  }
  if (last < text.length) out.push({ text: text.slice(last), tag: false })
  return out
}

// ---------- turns and steps ----------

export function stepsOfTurn(steps: Step[], n: number): Step[] {
  return steps.filter((s) => s.turn === n)
}

/** The folded line over a turn's steps. */
/** The steps the fold counts and lists: not the list cards, notes or the plan, which show on their own. */
export function foldedSteps(steps: Step[]): Step[] {
  return steps.filter((s) => s.kind !== 'list' && s.kind !== 'note' && s.kind !== 'plan')
}

/**
 * The folded steps' one line. While Gio works: what it is doing right now (the live
 * progress words, else the running step) and how many steps so far; once done, the count.
 */
export function workingLine(steps: Step[], running: boolean, live: string | null = null): string {
  const shown = foldedSteps(steps)
  const n = shown.length
  const count = `${n} step${n === 1 ? '' : 's'}`
  if (!running) return count
  const current = live ?? [...shown].reverse().find((s) => s.state === 'running')?.label ?? null
  if (current) return n ? `${current} \u00b7 ${count}` : current
  return n ? `Working \u00b7 ${count}` : 'Working'
}

/** The plan Gio shared for this turn, the latest one. */
export function planOf(steps: Step[]): string | null {
  const plan = [...steps].reverse().find((s) => s.kind === 'plan')
  return plan?.label ?? null
}

export function isEnded(status: RunStatus): boolean {
  return status === 'done' || status === 'stopped' || status === 'failed'
}

/** How recent an unfinished conversation must be for the panel to come back to it on open. */
export const RESUME_WINDOW_MS = 15 * 60_000

/**
 * The panel opens on a new conversation (Allan, 2026-12-19), with the earlier ones under the
 * clock. The one exception is a conversation Gio is still in the middle of (working, or waiting
 * for your word) touched in the last 15 minutes, so closing the panel never strands it.
 */
export function resumeOnOpen(threads: ThreadSummary[], now = Date.now()): string | null {
  const live = threads.find((t) => !isEnded(t.status) && now - Date.parse(t.updated_at ?? t.created_at) <= RESUME_WINDOW_MS)
  return live ? live.id : null
}

/** The words under a reply that ended a turn. */
export function turnFooter(run: RunView, turn: Turn): string | null {
  const last = run.turns[run.turns.length - 1]?.n === turn.n
  if (!last) return null
  if (run.status === 'stopped') return 'Stopped'
  if (run.status === 'failed') return null
  return null
}

export function yesLabel(q: AgentQuestion): string {
  if (q.permission === 'credits') return q.count && q.count > 1 ? `Yes, spend ${q.count} credits` : 'Yes, spend credits'
  if (q.permission === 'add') return q.count && q.count > 1 ? `Yes, add ${q.count} more` : 'Yes'
  if (q.permission === 'send') return q.count && q.count > 1 ? `Yes, send ${q.count} without asking` : 'Yes, send it'
  return 'Yes'
}

// ---------- sending, with your word ----------

/** The words on the card that waits for your Send: title, button and the hint under the box. */
export function sendCardWords(p: PendingSend): { title: string; button: string; hint: string; placeholder: string } {
  const who = p.person_name ?? 'this person'
  if (p.action === 'connect') {
    return { title: `Connection request to ${who}`, button: 'Send request', hint: p.version ?? `Your LinkedIn takes ${p.max} characters in a note.`, placeholder: 'Your note' }
  }
  return { title: `Message to ${who}`, button: 'Send message', hint: 'Sent from your LinkedIn, as you.', placeholder: 'Your message' }
}

/** "184 / 200", red when over. */
export function sendCounter(text: string, max: number): { text: string; over: boolean } {
  const n = text.replace(/\r/g, '').length
  return { text: `${n} / ${max}`, over: n > max }
}

/** The pending thing is one the recruiter answers (a question or a draft), not one the extension runs. */
export function pendingNeedsYou(p: PendingView | null | undefined): p is AgentQuestion | PendingSend | PendingReject | PendingCriteria {
  return !!p && (p.kind === 'ask' || p.kind === 'send' || p.kind === 'reject' || p.kind === 'criteria')
}

// ---------- acting in Gio ATS (1.4.0) ----------

/** The card's title: "Reject Priya Raman" or "Reject 3 people", and the job under it. */
export function rejectTitle(p: PendingReject, chosen: number): string {
  if (p.people.length === 1) return `Reject ${p.people[0].name}`
  return chosen === 1 ? 'Reject 1 person' : `Reject ${chosen} people`
}

/** The Reject button: names the count, never "Confirm". */
export function rejectButton(chosen: number): string {
  return chosen === 1 ? 'Reject 1' : `Reject ${chosen}`
}

/** "Today at 9:00" etc. for the morning option, in the panel's own time zone. */
export function morningLabel(iso: string | null, now = new Date()): string {
  if (!iso) return 'Tomorrow 9 AM'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Tomorrow 9 AM'
  // "9 AM" on the hour, "9:30 AM" otherwise: short enough for the segmented control.
  const time = d.getMinutes() === 0 ? d.toLocaleTimeString('en-US', { hour: 'numeric' }) : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - day.getTime()) / 86_400_000)
  const when = diff <= 0 ? 'Today' : diff === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return `${when} ${time}`
}

/** The email choices on the card, with the morning time in words. */
export function rejectEmailOptions(p: PendingReject): Array<{ value: RejectEmail; label: string; disabled: boolean }> {
  const canEmail = !!p.sender && p.templates.length > 0
  return [
    { value: 'soon', label: 'In 2 min', disabled: !canEmail },
    { value: 'morning', label: morningLabel(p.morning_at).replace(/^(Today|Tomorrow) /, ''), disabled: !canEmail },
    { value: 'none', label: 'No email', disabled: false },
  ]
}

/** The line under the email choice: from whom, or why there's no email. */
export function rejectEmailHint(p: PendingReject, email: RejectEmail, chosen: Array<{ email: string | null }>): string {
  if (!p.sender) return 'No email: nobody on this job has Gmail connected to send it.'
  if (!p.templates.length) return 'No email: this workspace has no rejection templates.'
  if (email === 'none') return 'They won\u2019t be told by email.'
  const missing = chosen.filter((c) => !c.email).length
  const when = email === 'soon' ? 'In 2 minutes' : morningLabel(p.morning_at).replace(/ (\d)/, ' at $1')
  const from = `${when} \u00b7 from ${p.sender}`
  return missing ? `${from} \u00b7 ${missing === 1 ? '1 has no email address' : `${missing} have no email address`} and won't be emailed` : from
}

/** Interviews Undo won't bring back: said on the card before Reject. */
export function interviewWarning(people: Array<{ upcoming_interviews: number }>): string | null {
  const n = people.reduce((sum, p) => sum + (p.upcoming_interviews || 0), 0)
  if (!n) return null
  return n === 1 ? '1 upcoming interview will be cancelled. Undo won\u2019t bring it back.' : `${n} upcoming interviews will be cancelled. Undo won\u2019t bring them back.`
}

/** Whether Reject can be pressed, and the answer it sends. */
export function rejectAnswer(p: PendingReject, chosen: string[], reasonId: string | null, templateId: string | null, email: RejectEmail, note: string): { ok: true; answer: RejectAnswer } | { ok: false; why: string } {
  const ids = chosen.filter((id) => p.people.some((x) => x.candidate_id === id))
  if (!ids.length) return { ok: false, why: 'Tick at least one person.' }
  if (!reasonId || !p.reasons.some((r) => r.id === reasonId)) return { ok: false, why: 'Pick a reason.' }
  const send = p.sender ? email : 'none'
  const template = templateId && p.templates.some((t) => t.id === templateId) ? templateId : null
  if (send !== 'none' && !template) return { ok: false, why: 'Pick the email, or choose not to email.' }
  return { ok: true, answer: { candidate_ids: ids, reason_id: reasonId, template_id: send === 'none' ? null : template, email: send, note: note.trim() ? note.trim().slice(0, 1000) : null } }
}

/** Steps of a turn that changed Gio ATS: each shows its line with Undo. */
export function actionSteps(steps: Step[]): Step[] {
  return steps.filter((s) => !!s.undo && (s.state === 'done' || s.state === 'failed'))
}

/** What Undo does, said in its tooltip: "Move 3 people back", "Restore Priya Raman". */
export function undoHint(u: StepUndo): string {
  if (u.kind === 'move') return u.items.length === 1 ? `Move ${u.items[0].name} back` : `Move ${u.items.length} people back`
  if (u.kind === 'reject') return u.items.length === 1 ? `Restore ${u.items[0].name} and cancel the email` : `Restore ${u.items.length} people and cancel the emails`
  if (u.kind === 'comment') return 'Take the comment back'
  return `Take the ${u.tag} tag off`
}

/** "2h ago", "Yesterday", "Dec 16" for the recent list. */
export function whenText(iso: string | null, now = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const diff = now.getTime() - d.getTime()
  const min = Math.round(diff / 60000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min}m ago`
  const h = Math.round(min / 60)
  if (h < 24 && d.getDate() === now.getDate()) return `${h}h ago`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ---------- lists ----------

export function rowLine(row: ListRow): string | null {
  const where = [row.title, row.company].filter(Boolean).join(' at ')
  const sub = [where, row.location].filter(Boolean).join(' \u00b7 ')
  return sub || null
}

/** "5 picked of 42 found" / "10 of 42 found" / "Nobody found", then "9 outside the US and Canada" when the search has places. */
export function listCount(list: ListData): string {
  const total = list.counts.total
  if (list.source === 'page') {
    const picked = (list.picks ?? []).length
    const people = total === 1 ? '1 person' : `${total} people`
    const gio = inGioCount(list)
    const out = outCount(list)
    return [`${people} from LinkedIn`, gio ? `${gio} already in Gio` : null, picked ? `${picked} picked` : null, out ? `${out} didn\u2019t make it` : null].filter(Boolean).join(' \u00b7 ')
  }
  if (!total) return 'Nobody found'
  const keys = new Set(list.rows.map((r) => r.key))
  const picked = (list.picks ?? []).filter((p) => keys.has(p.key)).length
  const head = picked ? `${picked} picked of ${total} found` : `${Math.min(list.rows.length, total)} of ${total} found`
  const outside = list.counts.outside ?? 0
  return outside ? `${head} \u00b7 ${outside} outside ${placesText(list.places ?? [])}` : head
}

/** "the US", "the US and Canada", "Mexico, Colombia and Peru"; "the job's places" when none are named. */
export function placesText(places: string[]): string {
  const short = places.map((p) => (p === 'United States' ? 'the US' : p === 'United Kingdom' ? 'the UK' : p))
  if (!short.length) return 'the search\u2019s places'
  if (short.length === 1) return short[0]
  return `${short.slice(0, -1).join(', ')} and ${short[short.length - 1]}`
}

/** Picks first, in Gio's order, then the rest as the search ranked them. */
export function orderedRows(list: ListData): Array<{ row: ListRow; why: string | null; picked: boolean }> {
  const picks = list.picks ?? []
  const byKey = new Map(list.rows.map((r) => [r.key, r]))
  const out: Array<{ row: ListRow; why: string | null; picked: boolean }> = []
  const used = new Set<string>()
  for (const p of picks) {
    const row = byKey.get(p.key)
    if (!row || used.has(p.key)) continue
    used.add(p.key)
    out.push({ row, why: p.why, picked: true })
  }
  for (const row of list.rows) {
    if (used.has(row.key)) continue
    used.add(row.key)
    out.push({ row, why: null, picked: false })
  }
  return out
}

// ---------- people already in Gio (1.3.6, 2026-12-19) ----------

/** How many rows on the list are people already in Gio. */
export function inGioCount(list: ListData): number {
  return list.rows.filter((r) => r.lane === 'gio' && !!r.candidate_id).length
}

/** What a row's icon opens: their Gio profile when they're in Gio, else LinkedIn. */
export function rowOpenTarget(row: ListRow, list: ListData, linkedin: (raw: string | null) => string | null): { kind: 'gio' | 'linkedin'; url: string } | null {
  if (row.lane === 'gio' && row.candidate_id) {
    const inJob = row.in_job === true && list.job
    return { kind: 'gio', url: inJob ? `/jobs/${list.job!.id}/candidates/${row.candidate_id}` : `/candidates/${row.candidate_id}` }
  }
  const url = linkedin(row.linkedin_url)
  return url ? { kind: 'linkedin', url } : null
}

/** The row's word for where they are: "Already in SDR" for the list's job, else the lane's. */
export function rowLaneText(row: ListRow, list: ListData, laneLabel: (lane: string | null) => string | null): string | null {
  if (row.lane === 'gio' && row.in_job === true && list.job) return `Already in ${list.job.title}`
  return laneLabel(row.lane)
}

/** The rows ticked when the card opens: Gio's picks, else the first five; never anyone already in the job. */
export function defaultChosen(rows: Array<{ row: ListRow; picked: boolean }>): string[] {
  const open = rows.filter((r) => canSaveRow(r.row) && r.row.in_job !== true && !r.row.out)
  const picks = open.filter((r) => r.picked)
  return (picks.length ? picks : open.slice(0, 5)).map((r) => r.row.key)
}

/** Whether the panel can save this row itself: someone in Gio or someone with a LinkedIn address. */
export function canSaveRow(row: ListRow): boolean {
  return !!row.candidate_id || !!row.linkedin_url
}

/** What the worker's full save needs of a row. */
export function saveRowOf(row: ListRow): SaveRow {
  return { key: row.key, name: row.name, linkedin_url: row.linkedin_url, title: row.title, company: row.company, location: row.location, candidate_id: row.candidate_id }
}

/** How many people one save request takes: each is a profile opened at a person's pace. */
export const SAVE_BATCH = 8

/** The rows in batches the worker finishes one request at a time. */
export function chunkRows<T>(rows: T[], size = SAVE_BATCH): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size))
  return out
}

/** The short word under a row once a save reached it. */
export function rowOutcomeText(o: SaveOutcome): string {
  if (o.status === 'held') return o.check?.verdict === 'unsure' ? 'Not saved \u00b7 couldn\u2019t confirm' : 'Not saved \u00b7 didn\u2019t make it'
  if (o.status === 'failed') return 'Could not be saved'
  if (o.status === 'not_run') return 'Not saved'
  const where = o.status === 'already' ? 'Already there' : 'Saved'
  if (o.resume === 'stored') return `${where} \u00b7 resume from LinkedIn`
  if (o.resume === 'none') return `${where} \u00b7 no resume${o.resume_miss ? ` (${RESUME_MISS_TEXT[o.resume_miss]})` : ''}`
  return where
}

/** The job's name in a save label ("Head of Design · Screening" is Head of Design); a pool save is "Talent pool". */
export function toastLabel(target: { kind: string }, label: string): string {
  if (target.kind !== 'job') return 'Talent pool'
  return label.split(' \u00b7 ')[0].trim() || label
}

/** "Ana Torres added to Gio ATS · Head of Design", "3 added to Gio ATS · Head of Design". */
export function addedToastText(count: number, names: string[], label: string): string {
  const who = count === 1 && names[0]?.trim() ? names[0].trim() : String(count)
  return `${who} added to Gio ATS \u00b7 ${label}`
}

/** When a save added nobody new: "Already in Gio ATS · Head of Design". */
export function alreadyToastText(label: string): string {
  return `Already in Gio ATS \u00b7 ${label}`
}

/** The steps that saved people and are new since the panel last looked: each gets one toast. */
export function newAddedSteps(steps: Step[], seen: Set<string>): Step[] {
  return steps.filter((s) => s.added && s.added.count > 0 && s.state === 'done' && !seen.has(s.id))
}

/** "Save 5 to…" */
export function saveLabel(n: number): string {
  return n ? `Save ${n} to\u2026` : 'Save to\u2026'
}

// ---------- suggestions ----------

export interface SuggestionInput {
  onProfile: boolean
  person: LinkedinPerson | null
  candidate: CandidateView | null
}

/** The chips over an empty composer, by situation: questions and advice as well as searches. "@" stays for the recruiter to fill. */
export function suggestions(input: SuggestionInput): string[] {
  const first = (input.person?.name ?? input.candidate?.name ?? '').trim().split(/\s+/)[0] || null
  const them = first ?? 'them'
  if (input.onProfile) {
    if (input.candidate) {
      const inJob = input.candidate.jobs.length > 0
      return [
        inJob ? `Check ${them}'s Gio Fit and suggest the next step` : `Add ${them} to the right job`,
        `Find five people like ${them}`,
        `Draft a note to ${them} about @`,
      ]
    }
    return [`Is ${them} a fit for any of my jobs?`, `Add ${them} to the right job`, `Draft a connection note to ${them}`]
  }
  // A mix: advice, a look at a job, a search (Gio asks which job it is for).
  return ['What should I focus on today?', 'Who in @ is waiting on me?', 'Find senior Android engineers in Mexico']
}

// ---------- messages written while Gio works (1.4.1, 2026-12-22) ----------

/** A message written while Gio worked: it waits in the panel and goes at Gio's next step. */
export interface QueuedItem {
  id: string
  text: string
  jobs: TurnJob[]
  at: string
  /** The page beside the panel when it was written, for a message that starts Gio again. */
  context: Record<string, unknown>
}

/** As many as the server takes in one go. */
export const QUEUE_MAX = 5
export const QUEUE_FULL_TEXT = 'Gio can hold 5 messages while it works. It reads them at its next step.'
/** chrome.storage.session: the queues by conversation, so closing the panel loses nothing. */
export const QUEUE_STORE = 'gio:queues'

export function queueAdd(queue: QueuedItem[], item: QueuedItem): QueuedItem[] | null {
  if (queue.length >= QUEUE_MAX) return null
  return [...queue, item]
}

export function queuePayload(queue: QueuedItem[]): Array<{ text: string; jobs: string[]; searches: string[] }> {
  return queue.slice(0, QUEUE_MAX).map((q) => {
    const { jobIds, searchIds } = tagIds(q.jobs)
    return { text: q.text, jobs: jobIds, searches: searchIds }
  })
}

/** What stays queued once the server took `taken` of the ones sent (sent in order; newer ones always stay). */
export function queueAfterTaken(queue: QueuedItem[], sentIds: string[], taken: number): QueuedItem[] {
  if (taken <= 0) return queue
  const gone = new Set(sentIds.slice(0, taken))
  return queue.filter((q) => !gone.has(q.id))
}

/**
 * When the queue goes: at Gio's next step while it works ("step"), as a message once it has
 * stopped, finished or failed ("message"), and not while a card waits for you ("hold": answer
 * it, or Send now).
 */
export function queueMove(run: RunView | null, busy: boolean): 'step' | 'message' | 'hold' {
  if (!run || !run.id) return 'hold'
  if (run.status === 'running') return 'step'
  if (run.status === 'waiting') return pendingNeedsYou(run.pending) ? 'hold' : 'step'
  return busy ? 'hold' : 'message'
}

/** The turns a sent queue shows at once, before the server answers. */
export function queuedTurns(turns: Turn[], items: QueuedItem[]): Turn[] {
  let n = turns.length
  return [...turns, ...items.map((q) => ({ n: ++n, text: q.text, jobs: q.jobs, at: q.at, reply: null }))]
}

export function composerPlaceholder(working: boolean, waitingOnYou: boolean, firstName: string | null, onProfile: boolean): string {
  if (working) return 'Write to Gio \u00b7 it reads this at its next step'
  if (waitingOnYou) return 'Answer, or say something else\u2026'
  return onProfile && firstName ? `Ask Gio about ${firstName}, or @ a job\u2026` : 'Ask Gio, or @ a job\u2026'
}

// ---------- criteria (1.5.0, 2026-12-22) ----------

/** How many on a list didn't make it on the criteria. */
export function outCount(list: ListData): number {
  return list.rows.filter((r) => r.out).length
}

/**
 * The card's rows split in two: everyone still in, and who didn't make it (on the list check,
 * or on the check before saving). Order within each is the card's.
 */
export function splitRows<T extends { row: ListRow }>(rows: T[], held: (key: string) => boolean): { kept: T[]; out: T[] } {
  const kept: T[] = []
  const out: T[] = []
  for (const r of rows) (r.row.out || held(r.row.key) ? out : kept).push(r)
  return { kept, out }
}

/** The mark before a criterion line: met, not met, can't tell. */
export function verdictMark(v: CheckVerdict): string {
  return v === 'met' ? '\u2713' : v === 'not_met' ? '\u2715' : '?'
}

export function verdictWord(v: CheckVerdict): string {
  return v === 'met' ? 'Met' : v === 'not_met' ? 'Not met' : 'Can\u2019t tell yet'
}

/** The card's title: "What Gio will check for SDR". */
export function criteriaTitle(p: PendingCriteria): string {
  return p.job_title ? `What Gio will check for ${p.job_title}` : 'What Gio will check'
}

export function criteriaLinesOf(p: PendingCriteria): CriteriaLine[] {
  return p.items.map((i) => ({ key: i.key, body: i.body, level: i.level, on: i.on, removed: false, scope: i.scope, editable: i.editable }))
}

/** Use these: what goes back, or why not yet. */
export function criteriaAnswer(lines: CriteriaLine[]): { ok: true; answer: { items: Array<{ key: string; body: string; level: 'must' | 'prefer'; on: boolean; removed: boolean }> }; count: number } | { ok: false; why: string } {
  const live = lines.filter((l) => l.on && !l.removed)
  if (live.some((l) => l.body.trim().length < 3)) return { ok: false, why: 'Write each criterion in a few words, or remove it.' }
  if (live.length > 12) return { ok: false, why: 'Keep it to 12 criteria or fewer.' }
  return { ok: true, answer: { items: lines.map((l) => ({ key: l.key, body: l.body.trim(), level: l.level, on: l.on, removed: l.removed })) }, count: live.length }
}

/** The button: "Use these 3", "Search without criteria" when none is left. */
export function criteriaButton(count: number): string {
  return count ? `Use ${count === 1 ? 'this 1' : `these ${count}`}` : 'Search without criteria'
}

/** Where a line comes from, under it. */
export function criteriaSource(l: CriteriaLine): string {
  if (l.scope === 'playbook') return l.on ? 'Virgilio\u2019s standing criterion' : 'Set aside for this search'
  if (l.scope === 'job') return 'This job\u2019s own'
  if (l.scope === 'new') return 'Gio\u2019s suggestion'
  return 'Yours'
}
