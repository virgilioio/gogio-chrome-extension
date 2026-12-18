// Find from the panel: what chrome-extension-api answers and the words for it.

export type FindLane = 'gio' | 'pdl' | 'apollo'

export interface FindRow {
  key: string
  lane: FindLane
  name: string
  title: string | null
  company: string | null
  location: string | null
  match_score: number | null
  match_tier: string | null
  candidate_id: string | null
  linkedin_url: string | null
  checks: Record<string, string | null> | null
}

export interface FindCreateResponse {
  project_id: string
  name: string
  criteria: Record<string, unknown>
  url: string
}

export interface FindRunResponse {
  project_id: string
  url: string
  rows: FindRow[]
  counts: { gio: number; pdl: number; apollo: number; total: number }
}

/** The lanes as the Find page names them; the provider is never named. */
export const LANE_LABEL: Record<FindLane, string> = {
  gio: 'Already in Gio',
  pdl: 'New from LinkedIn data',
  apollo: 'New',
}

export const LANE_ORDER: FindLane[] = ['gio', 'pdl', 'apollo']

/** "12 in Gio, 5 new from LinkedIn data and 40 new" */
export function foundText(counts: FindRunResponse['counts']): string {
  if (!counts.total) return 'Nobody matched yet.'
  const parts: string[] = []
  if (counts.gio) parts.push(`${counts.gio} already in Gio`)
  if (counts.pdl) parts.push(`${counts.pdl} new from LinkedIn data`)
  if (counts.apollo) parts.push(`${counts.apollo} new`)
  const who = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]
  return `${counts.total} ${counts.total === 1 ? 'person' : 'people'}: ${who}.`
}

/** The criteria in one line under the query: "Product Designer · Mexico · senior". */
export function criteriaLine(c: Record<string, unknown>): string {
  const list = (k: string) => (Array.isArray(c[k]) ? (c[k] as unknown[]).filter((x): x is string => typeof x === 'string') : [])
  const bits: string[] = []
  const titles = list('title_keywords')
  if (titles.length) bits.push(titles.slice(0, 2).join(' / '))
  const places = list('locations')
  if (places.length) bits.push(places.slice(0, 3).join(', '))
  const levels = list('seniorities')
  if (levels.length) bits.push(levels.join(', ').replace(/_/g, ' '))
  const skills = [...list('skills'), ...list('keywords')]
  if (skills.length) bits.push(skills.slice(0, 4).join(', '))
  return bits.join(' \u00b7 ')
}

/** An Apollo preview's checks in words: "Title matches · place filtered". */
export function checksLine(checks: Record<string, string | null> | null): string | null {
  if (!checks) return null
  const bits: string[] = []
  if (checks.title === 'yes') bits.push('Title matches')
  else if (checks.title === 'close') bits.push('Title close')
  else if (checks.title === 'no') bits.push('Title differs')
  if (checks.company === 'yes') bits.push('At a target company')
  if (checks.place === 'apollo') bits.push('place filtered')
  if (checks.skills === 'later') bits.push('skills checked once added')
  return bits.length ? bits.join(' \u00b7 ') : null
}

export const FIND_EXAMPLES = [
  'Senior product designers in Mexico City with B2B SaaS experience',
  'Account executives in Colombia or Peru who sold HR software',
  'Engineering managers in LATAM, remote, Python and AWS',
]
