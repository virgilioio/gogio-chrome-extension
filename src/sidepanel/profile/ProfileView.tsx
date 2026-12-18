import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Eyebrow, StatusLine } from '@/ui/Field'
import { askWorker } from '@/lib/messages'
import { fitLabel, placeLine, roleLine, type AddResponse, type AddTarget, type CandidateView, type JobLine, type LinkedinPerson } from '@/lib/api'
import { titleName } from '@/lib/pageText'
import { AddToJob } from './AddToJob'
import { ContactDetailsRow } from './ContactDetailsRow'
import { ResumeCard } from './ResumeCard'
import { useProfile, type ReadState } from './useProfile'
import { AskGio } from './AskGio'
import { PeopleLikeThis } from '../find/PeopleLikeThis'
import { FindResults } from '../find/FindResults'
import { AgentCard } from '../agent/AgentCard'

const FIT_POLL_MS = 6000
const FIT_POLL_LIMIT_MS = 5 * 60_000

function PersonCard({ title, read, onReread }: { title: string | null; read: ReadState | null; onReread: () => void }) {
  const fallbackName = titleName(title)
  if (!read || read.phase === 'reading') {
    return (
      <Card className="p-4" aria-busy="true">
        <Eyebrow>LinkedIn profile</Eyebrow>
        <div className="mt-1 font-poppins text-[17px] font-semibold tracking-[-0.02em]">{fallbackName ?? '\u00a0'}</div>
        <div className="mt-2 space-y-2">
          <div className="gio-shimmer h-[14px] w-3/4 rounded" />
          <div className="gio-shimmer h-[14px] w-1/2 rounded" />
        </div>
        <StatusLine>Reading the profile…</StatusLine>
      </Card>
    )
  }
  if (read.phase === 'error') {
    return (
      <Card className="p-4">
        <Eyebrow>LinkedIn profile</Eyebrow>
        <div className="mt-1 font-poppins text-[17px] font-semibold tracking-[-0.02em]">{fallbackName ?? 'This profile'}</div>
        <StatusLine tone="danger">{read.message}</StatusLine>
        <Button variant="secondary" className="mt-2 h-8 px-3 text-[12px]" onClick={onReread}>
          Read again
        </Button>
      </Card>
    )
  }
  const p = read.person
  const role = roleLine(p.current_title, p.current_company)
  const place = placeLine(p)
  return (
    <Card className="gio-arrive p-4">
      <div className="flex items-start justify-between gap-2">
        <Eyebrow>LinkedIn profile</Eyebrow>
        <button type="button" className="text-[11px] text-virgilio-muted underline-offset-2 hover:underline" onClick={onReread}>
          Read again
        </button>
      </div>
      <div className="mt-1 font-poppins text-[17px] font-semibold tracking-[-0.02em]">{p.name}</div>
      {role && !(p.headline && p.headline.toLowerCase().includes(role.toLowerCase())) && <div className="text-[13px]">{role}</div>}
      {p.headline && <div className="line-clamp-2 text-[12px] text-virgilio-muted">{p.headline}</div>}
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-virgilio-muted">
        {place && <span>{place}</span>}
        {p.experience.length > 0 && <span>{p.experience.length} position{p.experience.length === 1 ? '' : 's'}</span>}
        {p.skills.length > 0 && <span>{p.skills.length} skill{p.skills.length === 1 ? '' : 's'}</span>}
        {p.email && <span>{p.email}</span>}
        {p.open_to_work && <span className="text-[#1F7A4D]">Open to work</span>}
      </div>
    </Card>
  )
}

function FitChip({ job }: { job: JobLine }) {
  if (job.fit_state === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-virgilio-muted">
        <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" /> Gio is scoring…
      </span>
    )
  }
  if (job.fit_score != null) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px]">
        <span className="rounded-md bg-noir px-1.5 py-0.5 font-poppins text-[11px] font-semibold tabular-nums text-white">{job.fit_score}</span>
        <span className="text-virgilio-muted">{fitLabel(job.fit_score)}</span>
      </span>
    )
  }
  return <span className="text-[12px] text-virgilio-muted">No Gio Fit yet</span>
}

function statusWord(s: string | null): string | null {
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

function JobRows({ candidate }: { candidate: CandidateView }) {
  if (!candidate.jobs.length) return <div className="text-[12px] text-virgilio-muted">In the talent pool, not in a job yet.</div>
  return (
    <ul className="divide-y divide-virgilio-border">
      {candidate.jobs.map((j) => {
        const word = statusWord(j.status)
        return (
          <li key={j.association_id} className="py-2 first:pt-0 last:pb-0">
            <button
              type="button"
              className="block w-full text-left"
              onClick={() => void askWorker({ type: 'open', url: `/jobs/${j.job_id}/candidates/${candidate.id}` })}
            >
              <span className="block truncate text-[13px] font-medium">{j.job_title}</span>
              <span className="block truncate text-[12px] text-virgilio-muted">
                {[word ?? j.stage_name, j.job_code].filter(Boolean).join(' · ')}
              </span>
            </button>
            <div className="mt-1">
              <FitChip job={j} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

interface Props {
  tabId: number | null
  url: string | null
  title: string | null
}

export function ProfileView({ tabId, url, title }: Props) {
  const { key, entry, reread, setCandidate, refreshCandidate } = useProfile(tabId, url)
  const [mode, setMode] = useState<'idle' | 'job'>('idle')
  const [adding, setAdding] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const pollStart = useRef<number | null>(null)

  const read = entry?.read ?? null
  const lookup = entry?.lookup ?? null
  const person: LinkedinPerson | null = read?.phase === 'ready' ? read.person : null
  const candidate: CandidateView | null = lookup?.phase === 'ready' ? lookup.candidate : null

  // Follow Gio Fit and the resume read while something is in flight.
  const inFlight = !!candidate && (candidate.jobs.some((j) => j.fit_state === 'queued') || candidate.enrichment_status === 'processing')
  useEffect(() => {
    if (!inFlight) {
      pollStart.current = null
      return
    }
    pollStart.current ??= Date.now()
    const t = setInterval(() => {
      if (Date.now() - (pollStart.current ?? Date.now()) > FIT_POLL_LIMIT_MS) return
      void refreshCandidate()
    }, FIT_POLL_MS)
    return () => clearInterval(t)
  }, [inFlight, refreshCandidate])

  // A new profile: back to the start.
  useEffect(() => {
    setMode('idle')
    setLine(null)
  }, [key])

  const add = async (target: AddTarget, label: string) => {
    if (!person) return
    setAdding(true)
    setLine(null)
    const res = await askWorker<AddResponse>({ type: 'api', action: 'add', body: { person, target } })
    setAdding(false)
    if (!res.ok) {
      setLine({ text: res.error, tone: 'danger' })
      return
    }
    const { association, candidate_action } = res.data
    setCandidate(res.data.candidate)
    setMode('idle')
    if (target.kind === 'pool') {
      setLine({ text: candidate_action === 'created' ? 'Added to the talent pool.' : 'Already in Gio. Their profile was refreshed from LinkedIn.', tone: 'ok' })
    } else if (association?.action === 'already_in_job') {
      setLine({ text: `Already in ${label.split(' · ')[0]}.`, tone: 'muted' })
    } else {
      const fit = association?.fit === 'queued' ? ' Gio Fit is on its way.' : association?.fit === 'off' ? '' : ''
      setLine({ text: `Added to ${label}.${fit}`, tone: 'ok' })
    }
  }

  const inJobs = new Set((candidate?.jobs ?? []).map((j) => j.job_id))

  return (
    <div className="space-y-3 p-4">
      <PersonCard title={title} read={read} onReread={reread} />

      <Card className="p-4">
        {!lookup || lookup.phase === 'looking' ? (
          <div aria-busy="true">
            <Eyebrow>In Gio</Eyebrow>
            <div className="mt-2 space-y-2">
              <div className="gio-shimmer h-[14px] w-2/3 rounded" />
              <div className="gio-shimmer h-[14px] w-1/3 rounded" />
            </div>
          </div>
        ) : lookup.phase === 'error' ? (
          <div>
            <Eyebrow>In Gio</Eyebrow>
            <StatusLine tone="danger">{lookup.message}</StatusLine>
            <Button variant="secondary" className="mt-1 h-8 px-3 text-[12px]" onClick={reread}>
              Retry
            </Button>
          </div>
        ) : candidate ? (
          <div className="gio-arrive">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Eyebrow>In Gio</Eyebrow>
                <div className="mt-0.5 text-[13px]">
                  <span className="font-medium">{candidate.name}</span>
                  {candidate.email && <span className="text-virgilio-muted"> · {candidate.email}</span>}
                </div>
              </div>
              <Button variant="secondary" className="h-8 shrink-0 px-3 text-[12px]" onClick={() => void askWorker({ type: 'open', url: candidate.url })}>
                Open in Gio
              </Button>
            </div>
            <div className="mt-3">
              <JobRows candidate={candidate} />
            </div>
          </div>
        ) : (
          <div className="gio-arrive">
            <Eyebrow>In Gio</Eyebrow>
            <div className="mt-0.5 text-[13px]">Not in Gio yet.</div>
          </div>
        )}

        {lookup?.phase === 'ready' && (
          <div className="mt-3 border-t border-virgilio-border pt-3">
            {mode === 'job' ? (
              <AddToJob inJobs={inJobs} busy={adding} onAdd={add} onCancel={() => setMode('idle')} />
            ) : (
              <div className="flex gap-2">
                <Button className="flex-1" disabled={!person} onClick={() => setMode('job')}>
                  {candidate?.jobs.length ? 'Add to another job' : 'Add to a job'}
                </Button>
                {!candidate && (
                  <Button variant="secondary" className="flex-1" disabled={!person} loading={adding} onClick={() => void add({ kind: 'pool' }, 'the talent pool')}>
                    Talent pool
                  </Button>
                )}
              </div>
            )}
            <StatusLine tone={line?.tone ?? 'muted'}>{line?.text ?? (!person && read?.phase === 'reading' ? 'Gio is still reading the profile.' : null)}</StatusLine>
          </div>
        )}
      </Card>

      {candidate && key && (
        <>
          <ResumeCard
            candidate={candidate}
            profileKey={key}
            onSaved={() => {
              setCandidate({ ...candidate, enrichment_status: 'processing' })
              void refreshCandidate()
            }}
          />
          <ContactDetailsRow candidate={candidate} onChanged={(c) => c && setCandidate(c)} />
        </>
      )}

      {key && lookup?.phase === 'ready' && (
        <>
          <AskGio profileKey={key} person={person} candidate={candidate} />
          <AgentCard person={person} candidate={candidate} url={url} onProfile />
          <PeopleLikeThis person={person} candidate={candidate} />
          <FindResults />
        </>
      )}
    </div>
  )
}
