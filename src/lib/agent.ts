// Let Gio work (phase 3): what a run looks like to the panel and the words
// around it. The server (helper-agent) owns the run; the panel shows its
// steps, answers its questions and reads its report.
import type { CandidateView, LinkedinPerson } from './api'

export type RunStatus = 'running' | 'waiting' | 'done' | 'stopped' | 'failed'
export type StepKind = 'tool' | 'note' | 'ask' | 'report'
export type StepState = 'running' | 'done' | 'failed' | 'waiting' | 'answered'

export interface Step {
  id: string
  kind: StepKind
  label: string
  detail: string | null
  state: StepState
  at: string
}

export interface AgentQuestion {
  id: string
  question: string
  detail: string | null
  permission: 'add' | 'credits' | 'none'
  count: number | null
}

export interface RunView {
  id: string
  goal: string
  status: RunStatus
  steps: Step[]
  pending: AgentQuestion | null
  report: string | null
  error: string | null
  usage: { turns: number; tokens: number; adds: number; lookups: number }
  created_at: string
  finished_at: string | null
}

export interface AgentResponse {
  run: RunView
  continue: boolean
}

export interface AgentListResponse {
  runs: RunView[]
  left: number
}

/** What the run starts from: the profile on screen and whether they are in Gio. */
export function runContext(person: LinkedinPerson | null, candidate: CandidateView | null, url: string | null): Record<string, unknown> {
  const ctx: Record<string, unknown> = {}
  if (person) ctx.person = person
  if (candidate) ctx.candidate_id = candidate.id
  if (url) ctx.linkedin_url = url
  ctx.page = person || url ? 'profile' : 'other'
  return ctx
}

/** Goals to start from on a profile, by what Gio knows about them. */
export function agentStarters(candidate: CandidateView | null, person: LinkedinPerson | null): string[] {
  const first = (person?.name ?? candidate?.name ?? '').trim().split(/\s+/)[0] || null
  const them = first ?? 'them'
  if (candidate) {
    const inJob = candidate.jobs.length > 0
    return [
      inJob ? `Check ${them}'s Gio Fit and suggest the next step` : `Add ${them} to the right job`,
      `Build a shortlist of five people like ${them}`,
      `Find ${them}'s contact details`,
    ]
  }
  return [`Add ${them} to the right job`, `Build a shortlist of five people like ${them}`, `Add ${them} to the talent pool`]
}

/** Goals to start from off a profile. */
export const AGENT_EXAMPLES = [
  'Find five senior Android engineers in Mexico and add the best three to the Android job',
  'Which of my open jobs has the fewest candidates? Find ten people for it',
  'Build a shortlist of fintech product designers in Latin America',
]

/** The one line under the card's title while a run is on. */
export function statusText(run: RunView): string {
  switch (run.status) {
    case 'running':
      return 'Gio is working\u2026'
    case 'waiting':
      return 'Gio has a question for you.'
    case 'done':
      return `Done \u00b7 ${turnsText(run)}`
    case 'stopped':
      return 'Stopped.'
    case 'failed':
      return run.error ?? 'Gio could not finish.'
  }
}

export function turnsText(run: RunView): string {
  const parts: string[] = []
  if (run.usage.adds) parts.push(`${run.usage.adds} added`)
  if (run.usage.lookups) parts.push(`${run.usage.lookups} lookup${run.usage.lookups === 1 ? '' : 's'}`)
  parts.push(`${run.usage.turns} step${run.usage.turns === 1 ? '' : 's'}`)
  return parts.join(' \u00b7 ')
}

/** The yes button's words, from what the question allows. */
export function yesLabel(q: AgentQuestion): string {
  if (q.permission === 'credits') return q.count && q.count > 1 ? `Yes, spend ${q.count} credits` : 'Yes, spend credits'
  if (q.permission === 'add') return q.count && q.count > 1 ? `Yes, add ${q.count} more` : 'Yes, add more'
  return 'Yes'
}

/** A run from today that still wants the panel, to pick up on open. */
export function unfinished(runs: RunView[]): RunView | null {
  return runs.find((r) => r.status === 'running' || r.status === 'waiting') ?? null
}
