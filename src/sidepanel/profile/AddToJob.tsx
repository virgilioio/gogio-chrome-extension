import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { Input, Label, Select, StatusLine } from '@/ui/Field'
import { askWorker } from '@/lib/messages'
import type { AddTarget, JobOption, StageOption } from '@/lib/api'

// Open jobs are fetched once per panel session and kept.
let jobsCache: JobOption[] | null = null
const stagesCache = new Map<string, { stages: StageOption[]; entry: string | null }>()

export function useJobs() {
  const [jobs, setJobs] = useState<JobOption[] | null>(jobsCache)
  const [error, setError] = useState<string | null>(null)
  const load = async () => {
    setError(null)
    const res = await askWorker<{ jobs: JobOption[] }>({ type: 'api', action: 'jobs' })
    if (res.ok) {
      jobsCache = res.data.jobs
      setJobs(res.data.jobs)
    } else setError(res.error)
  }
  useEffect(() => {
    if (!jobsCache) void load()
  }, [])
  return { jobs, error, reload: load }
}

interface Props {
  /** Already in these jobs: they're listed but not offered. */
  inJobs: Set<string>
  busy: boolean
  onAdd: (target: AddTarget, label: string) => Promise<void>
  onCancel: () => void
}

/** Pick a job, then its stage (the entry stage by default), then Add. */
export function AddToJob({ inJobs, busy, onAdd, onCancel }: Props) {
  const { jobs, error, reload } = useJobs()
  const [query, setQuery] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const [stages, setStages] = useState<{ stages: StageOption[]; entry: string | null } | null>(null)
  const [stageId, setStageId] = useState<string | null>(null)
  const [stagesError, setStagesError] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    searchRef.current?.focus()
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (jobs ?? []).filter((j) => !inJobs.has(j.id))
    if (!q) return list.slice(0, 40)
    return list
      .filter((j) => `${j.title} ${j.client ?? ''} ${j.job_code ?? ''}`.toLowerCase().includes(q))
      .slice(0, 40)
  }, [jobs, query, inJobs])

  const pick = async (id: string) => {
    setJobId(id)
    setStagesError(null)
    const cached = stagesCache.get(id)
    if (cached) {
      setStages(cached)
      setStageId(cached.entry)
      return
    }
    setStages(null)
    const res = await askWorker<{ stages: StageOption[]; entry_stage_id: string | null }>({ type: 'api', action: 'stages', body: { job_id: id } })
    if (!res.ok) {
      setStagesError(res.error)
      return
    }
    const value = { stages: res.data.stages, entry: res.data.entry_stage_id }
    stagesCache.set(id, value)
    setStages(value)
    setStageId(value.entry)
  }

  const job = jobs?.find((j) => j.id === jobId) ?? null

  if (job) {
    return (
      <div className="space-y-3">
        <div>
          <Label>Job</Label>
          <button
            type="button"
            className="gio-pressable flex h-9 w-full items-center justify-between rounded-lg border border-virgilio-border bg-white px-3 text-left text-[13px]"
            onClick={() => {
              setJobId(null)
              setStages(null)
            }}
          >
            <span className="truncate">
              {job.title}
              {job.client ? <span className="text-virgilio-muted"> · {job.client}</span> : null}
            </span>
            <span className="ml-2 shrink-0 text-[12px] text-virgilio-muted">Change</span>
          </button>
        </div>
        <div>
          <Label htmlFor="gio-stage">Stage</Label>
          {stages ? (
            <Select id="gio-stage" value={stageId ?? ''} onChange={(e) => setStageId(e.target.value)}>
              {stages.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.id === stages.entry ? ' (default)' : ''}
                </option>
              ))}
            </Select>
          ) : (
            <div className="gio-shimmer h-9 rounded-lg" aria-busy="true" />
          )}
          <StatusLine tone="danger">{stagesError}</StatusLine>
        </div>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            loading={busy}
            disabled={!stages || !stageId}
            onClick={() => {
              const stage = stages?.stages.find((s) => s.id === stageId)
              void onAdd({ kind: 'job', job_id: job.id, stage_id: stageId }, `${job.title}${stage ? ` · ${stage.name}` : ''}`)
            }}
          >
            Add to job
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
        {!job.scoring && <StatusLine>Gio Fit scoring is off for this job.</StatusLine>}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <Input ref={searchRef} placeholder="Search open jobs" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search open jobs" />
      <div className="max-h-[232px] overflow-y-auto rounded-lg border border-virgilio-border" role="listbox" aria-label="Open jobs">
        {jobs === null && !error && (
          <div className="space-y-2 p-2" aria-busy="true">
            <div className="gio-shimmer h-10 rounded-md" />
            <div className="gio-shimmer h-10 rounded-md" />
            <div className="gio-shimmer h-10 rounded-md" />
          </div>
        )}
        {error && (
          <div className="p-3 text-[12px]">
            <span className="text-danger">Couldn&rsquo;t load your jobs.</span>{' '}
            <button type="button" className="font-medium underline" onClick={() => void reload()}>
              Retry
            </button>
          </div>
        )}
        {jobs && !shown.length && (
          <div className="p-3 text-[12px] text-virgilio-muted">{query ? 'No open job matches.' : 'No open jobs to add to.'}</div>
        )}
        {shown.map((j) => (
          <button
            key={j.id}
            type="button"
            role="option"
            aria-selected={false}
            className="flex w-full items-start gap-2 border-b border-virgilio-border px-3 py-2 text-left last:border-b-0 hover:bg-[#F4F3EF]"
            onClick={() => void pick(j.id)}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{j.title}</span>
              <span className="block truncate text-[12px] text-virgilio-muted">
                {[j.client, j.job_code].filter(Boolean).join(' · ')}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="flex justify-end">
        <Button variant="ghost" className="h-8" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
