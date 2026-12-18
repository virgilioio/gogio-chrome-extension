// What chrome-extension-api answers, as the panel reads it.

export interface LinkedinExperience {
  title: string
  company: string
  start_date: string | null
  end_date: string | null
  is_current: boolean
  location: string | null
  description: string | null
}

export interface LinkedinPerson {
  linkedin_url: string | null
  name: string | null
  headline: string | null
  current_title: string | null
  current_company: string | null
  location_city: string | null
  location_state: string | null
  location_country: string | null
  about: string | null
  email: string | null
  phone: string | null
  websites: string[]
  experience: LinkedinExperience[]
  education: Array<{ institution: string; degree: string | null; field: string | null; start_year: number | null; end_year: number | null }>
  skills: string[]
  languages: string[]
  open_to_work: boolean
}

export interface JobLine {
  association_id: string
  job_id: string
  job_title: string
  job_code: string | null
  job_status: string | null
  stage_name: string | null
  status: string | null
  fit_score: number | null
  fit_at: string | null
  fit_state: 'queued' | 'scored' | 'none'
}

export interface CandidateView {
  id: string
  name: string
  email: string | null
  phone: string | null
  linkedin_url: string | null
  title: string | null
  company: string | null
  location: string | null
  apollo_collected_at: string | null
  has_provider_id: boolean
  enrichment_status: string | null
  resume: { id: string; file_name: string; at: string } | null
  can_find_contact_details: boolean
  jobs: JobLine[]
  /** The path in Gio ATS to open them at. */
  url: string
}

export type LookupResponse = { exists: false } | { exists: true; candidate: CandidateView; reasons?: string[] }

export interface JobOption {
  id: string
  title: string
  job_code: string | null
  client: string | null
  scoring: boolean
}

export interface StageOption {
  id: string
  name: string
  type: string | null
  position: number
}

export type AddTarget = { kind: 'pool' } | { kind: 'job'; job_id: string; stage_id?: string | null }

export interface AddResponse {
  candidate_id: string
  candidate_action: 'created' | 'updated'
  association: { id: string; action: 'added' | 'already_in_job'; fit: 'queued' | 'off' | 'closed' | 'has_score' | 'resume' } | null
  candidate: CandidateView | null
  /** With a full save: stored (LinkedIn's PDF is their resume now), kept (they had one) or none. */
  resume?: 'stored' | 'kept' | 'none'
}

export interface ContactDetailsResponse {
  status: number
  result: {
    results?: Array<{ candidate_id: string; success: boolean; error?: string; found?: Record<string, boolean>; phone_requested?: boolean }>
    credits_used?: number
    credits_remaining?: number
    cycle_end?: string | null
    error?: string
    error_code?: string
  }
  candidate: CandidateView | null
}

/** Where a person lives, in one line. */
export function placeLine(p: { location_city: string | null; location_state: string | null; location_country: string | null }): string | null {
  const parts = [p.location_city, p.location_state, p.location_country].filter((x): x is string => !!x)
  return parts.length ? parts.join(', ') : null
}

/** "Head of Design at Clera", or whichever half there is. */
export function roleLine(title: string | null, company: string | null): string | null {
  if (title && company) return `${title} at ${company}`
  return title || company || null
}

/** Gio Fit's bands, the ATS's own thresholds. */
export function fitLabel(score: number): string {
  if (score >= 75) return 'Excellent fit'
  if (score >= 65) return 'Strong fit'
  if (score >= 50) return 'Good fit'
  if (score >= 40) return 'Fair fit'
  return 'Lower fit'
}

/** What the contact lookup offers next: details first, then the phone on its own. */
export type LookupState = 'details' | 'phone' | null
export function lookupState(c: Pick<CandidateView, 'apollo_collected_at' | 'linkedin_url' | 'phone' | 'has_provider_id'> | null | undefined): LookupState {
  if (!c) return null
  if (!c.apollo_collected_at) return c.linkedin_url?.trim() ? 'details' : null
  if (c.phone?.trim()) return null
  return c.linkedin_url?.trim() || c.has_provider_id ? 'phone' : null
}

/** "Dec 19": when the credits come back. */
export function renewDay(cycleEnd: string | null | undefined): string | null {
  if (!cycleEnd) return null
  const d = new Date(cycleEnd)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** A lookup refusal in words; never the provider's or the server's own text. */
export function lookupErrorText(res: ContactDetailsResponse['result']): string {
  switch (res.error_code) {
    case 'CREDITS_EXHAUSTED': {
      const day = renewDay(res.cycle_end)
      return day ? `No credits left until ${day}` : 'No credits left this month'
    }
    case 'NOT_ALLOWED':
      return 'Only admins and the job\u2019s Recruiter or Sourcer can find contact details'
    case 'NOT_CONFIGURED':
      return 'Contact lookups aren\u2019t set up for this workspace'
    default:
      return 'Couldn\u2019t find contact details'
  }
}

/** "an email, a title and work history" */
export function foundList(f: Record<string, boolean> | undefined): string | null {
  if (!f) return null
  const parts: string[] = []
  if (f.email) parts.push('an email')
  if (f.phone) parts.push('a phone')
  if (f.title) parts.push('a title')
  if (f.work_history) parts.push('work history')
  if (f.location) parts.push('a location')
  if (!parts.length) return null
  if (parts.length === 1) return parts[0]
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}
