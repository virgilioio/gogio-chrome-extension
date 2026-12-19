import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { StatusLine } from '@/ui/Field'
import { ChevronDown } from '@/ui/icons'
import { askWorker } from '@/lib/messages'
import { fitLabel, placeLine, roleLine, type AddResponse, type AddTarget, type CandidateView, type JobLine, type LinkedinPerson } from '@/lib/api'
import { titleName } from '@/lib/pageText'
import { addedToastText, alreadyToastText, pageLine, statusWord, stripChip, toastLabel } from '@/lib/thread'
import { showToast } from '@/ui/Toast'
import { AddToJob } from '../profile/AddToJob'
import { ContactDetailsRow } from '../profile/ContactDetailsRow'
import { ResumeCard } from '../profile/ResumeCard'
import type { LookupState, ReadState } from '../profile/useProfile'

// The one line under the header that says where you are. On a LinkedIn
// profile: the person, and one chip for where they are in Gio; the chevron
// opens the detail (their jobs with Gio Fit, Add to job, the resume, contact
// details), the four cards of the first panel folded into one. Off a profile:
// the page in a few words.

export function FitChip({ job }: { job: JobLine }) {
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

function JobRows({ candidate }: { candidate: CandidateView }) {
  if (!candidate.jobs.length) return <div className="text-[12px] text-virgilio-muted">In the talent pool, not in a job yet.</div>
  return (
    <ul className="divide-y divide-virgilio-border">
      {candidate.jobs.map((j) => {
        const word = statusWord(j.status)
        return (
          <li key={j.association_id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
            <button
              type="button"
              className="block min-w-0 flex-1 text-left"
              onClick={() => void askWorker({ type: 'open', url: `/jobs/${j.job_id}/candidates/${candidate.id}` })}
            >
              <span className="block truncate text-[13px] font-medium">{j.job_title}</span>
              <span className="block truncate text-[12px] text-virgilio-muted">{[word ?? j.stage_name, j.job_code].filter(Boolean).join(' \u00b7 ')}</span>
            </button>
            <FitChip job={j} />
          </li>
        )
      })}
    </ul>
  )
}

interface Props {
  onProfile: boolean
  url: string | null
  title: string | null
  profileKey: string | null
  read: ReadState | null
  lookup: LookupState | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onReread: () => void
  setCandidate: (c: CandidateView | null) => void
  refreshCandidate: () => Promise<void>
}

export function ContextStrip({ onProfile, url, title, profileKey, read, lookup, open, onOpenChange, onReread, setCandidate, refreshCandidate }: Props) {
  const [mode, setMode] = useState<'idle' | 'job'>('idle')
  const [adding, setAdding] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const lastKey = useRef<string | null>(null)

  // A new profile folds the detail and starts over.
  useEffect(() => {
    if (lastKey.current !== profileKey) {
      lastKey.current = profileKey
      onOpenChange(false)
      setMode('idle')
      setLine(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey])

  if (!onProfile) {
    return (
      <div className="flex h-10 items-center border-b border-virgilio-border px-4 text-[12px] text-virgilio-muted" data-strip="page">
        <span className="truncate">{pageLine(url, title)}</span>
      </div>
    )
  }

  const person: LinkedinPerson | null = read?.phase === 'ready' ? read.person : null
  const candidate: CandidateView | null = lookup?.phase === 'ready' ? lookup.candidate : null
  const name = person?.name ?? candidate?.name ?? titleName(title) ?? 'This profile'
  const role = person ? roleLine(person.current_title, person.current_company) : candidate ? roleLine(candidate.title, candidate.company) : null
  const chip = stripChip(!lookup || lookup.phase === 'looking' ? 'looking' : lookup.phase === 'error' ? 'error' : 'ready', candidate)
  const chipClass =
    chip.tone === 'in' ? 'bg-noir text-white' : chip.tone === 'out' ? 'border border-virgilio-border bg-white text-virgilio-muted' : 'border border-virgilio-border bg-white text-virgilio-muted'
  const reading = !read || read.phase === 'reading'

  const add = async (target: AddTarget, label: string) => {
    if (!person && !candidate) return
    setAdding(true)
    setLine(null)
    const body: Record<string, unknown> = { target }
    if (candidate) body.candidate_id = candidate.id
    else body.person = person
    const res = await askWorker<AddResponse>({ type: 'api', action: 'add', body })
    setAdding(false)
    if (!res.ok) {
      setLine({ text: res.error, tone: 'danger' })
      return
    }
    const { association, candidate_action } = res.data
    setCandidate(res.data.candidate)
    setMode('idle')
    const where = toastLabel(target, label)
    const jobId = target.kind === 'job' ? target.job_id : null
    const action = jobId ? { label: 'Open job', onClick: () => void askWorker({ type: 'open', url: `/jobs/${jobId}` }) } : undefined
    const added = target.kind === 'pool' ? candidate_action === 'created' : association?.action !== 'already_in_job'
    showToast({ text: added ? addedToastText(1, [res.data.candidate?.name ?? name], where) : alreadyToastText(where), action })
    if (target.kind === 'pool') {
      setLine({ text: candidate_action === 'created' ? 'Added to the talent pool.' : 'Already in Gio. Their profile was refreshed from LinkedIn.', tone: 'ok' })
    } else if (association?.action === 'already_in_job') {
      setLine({ text: `Already in ${label.split(' \u00b7 ')[0]}.`, tone: 'muted' })
    } else {
      setLine({ text: `Added to ${label}.${association?.fit === 'queued' ? ' Gio Fit is on its way.' : ''}`, tone: 'ok' })
    }
  }

  const inJobs = new Set((candidate?.jobs ?? []).map((j) => j.job_id))

  return (
    <div className="border-b border-virgilio-border" data-strip="profile">
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-[#FAF9F5]"
        aria-expanded={open}
        aria-controls="gio-strip-detail"
        onClick={() => onOpenChange(!open)}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{name}</span>
          {reading && !role ? (
            <span className="gio-shimmer mt-1 block h-[12px] w-2/3 rounded" aria-busy="true" />
          ) : (
            <span className="block truncate text-[12px] text-virgilio-muted">{role ?? (read?.phase === 'error' ? 'Could not read the profile' : '\u00a0')}</span>
          )}
        </span>
        <span className={`inline-flex h-6 max-w-[55%] shrink-0 items-center rounded-full px-2 text-[11px] font-medium ${chipClass}`} data-chip={chip.tone}>
          {chip.tone === 'muted' && lookup?.phase !== 'error' && <span className="gio-spinner mr-1.5 !h-2.5 !w-2.5 !border-[1.5px]" aria-hidden="true" />}
          <span className="truncate">{chip.text}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-virgilio-muted transition-transform duration-hover ease-out ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div id="gio-strip-detail" className="gio-arrive space-y-3 border-t border-virgilio-border bg-white px-4 py-3">
          {person && (
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-virgilio-muted">
              {placeLine(person) && <span>{placeLine(person)}</span>}
              {person.experience.length > 0 && <span>{person.experience.length} position{person.experience.length === 1 ? '' : 's'}</span>}
              {person.skills.length > 0 && <span>{person.skills.length} skill{person.skills.length === 1 ? '' : 's'}</span>}
              {person.email && <span>{person.email}</span>}
              {person.open_to_work && <span className="text-[#1F7A4D]">Open to work</span>}
            </div>
          )}
          {read?.phase === 'error' && (
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-danger">{read.message}</span>
              <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onReread}>
                Read again
              </button>
            </div>
          )}
          {lookup?.phase === 'error' && (
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-danger">{lookup.message}</span>
              <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onReread}>
                Retry
              </button>
            </div>
          )}

          {candidate && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12px] text-virgilio-muted">{candidate.email ? `In Gio as ${candidate.name} \u00b7 ${candidate.email}` : `In Gio as ${candidate.name}`}</div>
                <button type="button" className="shrink-0 text-[12px] font-medium underline-offset-2 hover:underline" onClick={() => void askWorker({ type: 'open', url: candidate.url })}>
                  Open in Gio
                </button>
              </div>
              <div className="mt-2">
                <JobRows candidate={candidate} />
              </div>
            </div>
          )}

          {lookup?.phase === 'ready' && (
            <div>
              {mode === 'job' ? (
                <AddToJob inJobs={inJobs} busy={adding} onAdd={add} onCancel={() => setMode('idle')} />
              ) : (
                <div className="flex gap-2">
                  <Button className="h-8 flex-1 px-3 text-[12px]" disabled={!person && !candidate} onClick={() => setMode('job')}>
                    {candidate?.jobs.length ? 'Add to another job' : 'Add to a job'}
                  </Button>
                  {!candidate && (
                    <Button variant="secondary" className="h-8 flex-1 px-3 text-[12px]" disabled={!person} loading={adding} onClick={() => void add({ kind: 'pool' }, 'the talent pool')}>
                      Talent pool
                    </Button>
                  )}
                </div>
              )}
              <StatusLine tone={line?.tone ?? 'muted'}>{line?.text ?? (!person && reading ? 'Gio is still reading the profile.' : null)}</StatusLine>
            </div>
          )}

          {candidate && profileKey && (
            <>
              <ResumeCard
                candidate={candidate}
                profileKey={profileKey}
                onSaved={() => {
                  setCandidate({ ...candidate, enrichment_status: 'processing' })
                  void refreshCandidate()
                }}
              />
              <ContactDetailsRow candidate={candidate} onChanged={(c) => c && setCandidate(c)} />
            </>
          )}
        </div>
      )}
    </div>
  )
}
