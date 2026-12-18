// Ask Gio in the panel: the ready questions and the answer shapes.

import type { CandidateView, JobLine, LinkedinPerson } from './api'

export interface AskTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface AskResponse {
  answer: string
  read: { profile: boolean; in_gio: boolean; dossiers: number; open_jobs: number }
}

/**
 * Three ready questions for the situation: a scored candidate gets questions
 * about their Gio Fit, anyone else about the profile and the open jobs. The
 * best-scored active job names the first question.
 */
export function askPresets(candidate: CandidateView | null, person: LinkedinPerson | null): string[] {
  const scored = (candidate?.jobs ?? []).filter((j): j is JobLine & { fit_score: number } => typeof j.fit_score === 'number')
  if (scored.length) {
    const top = [...scored].sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1) || b.fit_score - a.fit_score)[0]
    return [`Why ${top.fit_score} for ${top.job_title}?`, 'What should I verify in a call?', 'Strongest signal and biggest risk']
  }
  const first = person?.name?.split(/\s+/)[0]
  return ['Which of my open jobs fit them?', `Summarise ${first ? `${first}'s` : 'this'} profile in three lines`, "What's missing from this profile?"]
}

/** What Gio read, in one short line under the answer. */
export function readLine(read: AskResponse['read']): string {
  const parts: string[] = []
  parts.push(read.profile ? 'the profile' : 'no profile')
  if (read.dossiers) parts.push(`${read.dossiers} Gio Fit ${read.dossiers === 1 ? 'dossier' : 'dossiers'}`)
  else if (read.in_gio) parts.push('their Gio record')
  parts.push(`${read.open_jobs} open ${read.open_jobs === 1 ? 'job' : 'jobs'}`)
  return `Gio read ${parts.join(', ')}.`
}
