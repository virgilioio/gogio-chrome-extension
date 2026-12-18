import { useEffect, useRef } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Eyebrow, StatusLine } from '@/ui/Field'
import { ExternalLink, Search } from '@/ui/icons'
import { askWorker } from '@/lib/messages'
import { checksLine, criteriaLine, foundText, LANE_LABEL, LANE_ORDER, type FindRow } from '@/lib/find'
import { useFindSearch, type FindState } from './useFindSearch'

function QueryPill({ label, sweeping }: { label: string; sweeping: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-lg border border-virgilio-border bg-[#FAFAF8] px-3 py-2 text-[13px] leading-[18px] ${sweeping ? 'gio-sweep' : ''}`}>
      <span className="line-clamp-2">{label}</span>
    </div>
  )
}

function Row({ row }: { row: FindRow }) {
  const where = [row.title, row.company].filter(Boolean).join(' at ')
  const right = row.match_score != null ? <span className="rounded-md bg-noir px-1.5 py-0.5 font-poppins text-[11px] font-semibold tabular-nums text-white">{row.match_score}</span> : null
  const sub = [where, row.location].filter(Boolean).join(' · ')
  const checks = row.match_score == null ? checksLine(row.checks) : null
  const open = () => {
    if (row.candidate_id) void askWorker({ type: 'open', url: `/candidates/${row.candidate_id}` })
    else if (row.linkedin_url) void askWorker({ type: 'open', url: row.linkedin_url })
  }
  const clickable = !!(row.candidate_id || row.linkedin_url)
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <button type="button" className="flex w-full items-start justify-between gap-2 text-left disabled:cursor-default" onClick={open} disabled={!clickable}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{row.name}</span>
          {sub && <span className="block truncate text-[12px] text-virgilio-muted">{sub}</span>}
          {checks && <span className="block truncate text-[11px] text-virgilio-muted">{checks}</span>}
        </span>
        {right}
      </button>
    </li>
  )
}

function Lanes({ rows }: { rows: FindRow[] }) {
  return (
    <div className="mt-3 space-y-3">
      {LANE_ORDER.map((lane) => {
        const inLane = rows.filter((r) => r.lane === lane)
        if (!inLane.length) return null
        return (
          <div key={lane}>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.04em] text-virgilio-muted">{LANE_LABEL[lane]}</div>
            <ul className="divide-y divide-virgilio-border">
              {inLane.map((r) => (
                <Row key={r.key} row={r} />
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function Searching({ state }: { state: Extract<FindState, { phase: 'creating' | 'running' }> }) {
  return (
    <div aria-busy="true">
      <QueryPill label={state.label} sweeping />
      <div className="mt-2 flex items-center gap-2 text-[12px] text-virgilio-muted">
        <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" />
        {state.phase === 'creating' ? 'Gio is writing the search…' : 'Searching your pool, then LinkedIn data…'}
      </div>
      {state.phase === 'running' && <div className="mt-1 text-[11px] text-virgilio-muted">{criteriaLine(state.project.criteria)}</div>}
      <div className="mt-3 space-y-2">
        <div className="gio-shimmer h-[14px] w-3/4 rounded" />
        <div className="gio-shimmer h-[14px] w-1/2 rounded" />
        <div className="gio-shimmer h-[14px] w-2/3 rounded" />
      </div>
    </div>
  )
}

/** The panel's search: what it's doing, then the top ten in the Find page's lanes. */
export function FindResults() {
  const { state, clear, retry } = useFindSearch()
  const ref = useRef<HTMLDivElement>(null)
  // A search started lower on the page comes into view as it starts.
  const started = state.phase === 'creating'
  useEffect(() => {
    if (started) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [started])
  if (state.phase === 'idle') return null
  const project = 'project' in state ? state.project : null
  const openInGio = project ? () => void askWorker({ type: 'open', url: project.url }) : null

  return (
    <Card ref={ref} className="gio-arrive p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Search className="h-3.5 w-3.5 text-virgilio-muted" />
          <Eyebrow>Find</Eyebrow>
        </div>
        <button type="button" className="text-[11px] text-virgilio-muted underline-offset-2 hover:underline" onClick={clear}>
          {state.phase === 'done' || state.phase === 'error' ? 'New search' : 'Stop'}
        </button>
      </div>

      <div className="mt-2">
        {state.phase === 'creating' || state.phase === 'running' ? (
          <Searching state={state} />
        ) : state.phase === 'error' ? (
          <div>
            <QueryPill label={state.label} sweeping={false} />
            <StatusLine tone="danger">{state.message}</StatusLine>
            <div className="mt-1 flex gap-2">
              <Button variant="secondary" className="h-8 px-3 text-[12px]" onClick={retry}>
                Retry
              </Button>
              {openInGio && (
                <Button variant="secondary" className="h-8 px-3 text-[12px]" onClick={openInGio}>
                  Open in Gio
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <QueryPill label={state.label} sweeping={false} />
            <div className="mt-1 text-[11px] text-virgilio-muted">{criteriaLine(state.project.criteria)}</div>
            <div className="mt-2 text-[12px]">{foundText(state.result.counts)}</div>
            {state.result.rows.length > 0 && <Lanes rows={state.result.rows} />}
            {state.result.counts.total > state.result.rows.length && (
              <div className="mt-2 text-[11px] text-virgilio-muted">
                The first {state.result.rows.length} here. Everyone, and adding them to a job, is on the Find page.
              </div>
            )}
          </div>
        )}
      </div>

      {openInGio && state.phase !== 'error' && (
        <Button className="mt-3 w-full gap-1.5" variant={state.phase === 'done' ? 'primary' : 'secondary'} onClick={openInGio}>
          Open in Gio <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      )}
    </Card>
  )
}
