import { useMemo, useState } from 'react'
import { Button } from '@/ui/Button'
import { StatusLine } from '@/ui/Field'
import { askWorker } from '@/lib/messages'
import type { AddResponse, AddTarget } from '@/lib/api'
import { LANE_LABEL, type FindLane } from '@/lib/find'
import { addBodyFor, canSaveRow, listCount, orderedRows, placesText, saveLabel, savedText, type ListData } from '@/lib/thread'
import { AddToJob } from '../profile/AddToJob'

interface Props {
  list: ListData
  /** After a save: the words for the thread, so Gio knows. */
  onSaved: (note: string) => void
}

function laneWord(lane: string | null): string | null {
  if (!lane) return null
  return LANE_LABEL[lane as FindLane] ?? null
}

/**
 * A shortlist Gio built: the Find search's rows with Gio's picks first and
 * why, checkboxes to choose, Save to a job and stage (a direct call per row,
 * no model), Open in Gio for the whole search.
 */
export function ListCard({ list, onSaved }: Props) {
  const rows = useMemo(() => orderedRows(list), [list])
  const [chosen, setChosen] = useState<Set<string>>(() => {
    const picks = rows.filter((r) => r.picked && canSaveRow(r.row)).map((r) => r.row.key)
    return new Set(picks.length ? picks : rows.filter((r) => canSaveRow(r.row)).slice(0, 5).map((r) => r.row.key))
  })
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const [showAll, setShowAll] = useState(false)

  const shown = showAll ? rows : rows.slice(0, Math.max(5, rows.filter((r) => r.picked).length))
  const skipped = rows.filter((r) => chosen.has(r.row.key) && !canSaveRow(r.row)).length

  const toggle = (key: string) => {
    setChosen((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })
  }

  const save = async (target: AddTarget, label: string) => {
    const toSave = rows.filter((r) => chosen.has(r.row.key) && canSaveRow(r.row))
    setSaving(true)
    setLine(null)
    let saved = 0
    let already = 0
    let failed = 0
    for (const r of toSave) {
      const res = await askWorker<AddResponse>({ type: 'api', action: 'add', body: addBodyFor(r.row, target) })
      if (!res.ok) failed++
      else if (res.data.association?.action === 'already_in_job' || (target.kind === 'pool' && res.data.candidate_action === 'updated' && r.row.candidate_id)) already++
      else saved++
    }
    setSaving(false)
    setPicking(false)
    const text = savedText(saved, already, failed, label)
    setLine({ text, tone: failed && !saved ? 'danger' : 'ok' })
    onSaved(text)
  }

  return (
    <div className="gio-arrive rounded-xl border border-virgilio-border bg-white" data-list-card={list.project_id}>
      <div className="flex items-start justify-between gap-2 px-3 pt-3">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium">{list.title ?? list.name}</div>
          <div className="text-[12px] text-virgilio-muted">{listCount(list)}</div>
          {list.source === 'page' && list.filters && (
            <div className="truncate text-[12px] text-virgilio-muted" data-list-filters>
              {list.filters}
            </div>
          )}
          {list.job && (
            <div className="truncate text-[12px] text-virgilio-muted" data-list-job>
              Linked to <span className="text-virgilio-blue">{list.job.title}</span>
              {list.job.job_code && <span> {list.job.job_code}</span>}
            </div>
          )}
        </div>
        <button type="button" className="shrink-0 text-[12px] font-medium underline-offset-2 hover:underline" onClick={() => void askWorker({ type: 'open', url: list.url })}>
          {list.source === 'page' ? 'Open on LinkedIn' : 'Open in Gio'}
        </button>
      </div>

      <ul className="mt-2 divide-y divide-virgilio-border border-t border-virgilio-border">
        {shown.map(({ row, why, picked }) => {
          const where = [row.title, row.company].filter(Boolean).join(' at ')
          const savable = canSaveRow(row)
          return (
            <li key={row.key} className="flex items-start gap-2.5 px-3 py-2">
              <input
                type="checkbox"
                className="mt-[3px] h-[14px] w-[14px] shrink-0 accent-virgilio-purple"
                checked={chosen.has(row.key)}
                onChange={() => toggle(row.key)}
                aria-label={`Choose ${row.name}`}
                disabled={saving}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[13px] font-medium">{row.name}</span>
                  {picked && <span className="shrink-0 rounded-full bg-[#EDE4FF] px-1.5 text-[10.5px] font-medium text-[#5B21B6]">Pick</span>}
                </span>
                {(where || row.location) && (
                  <span className="block truncate text-[12px] text-virgilio-muted">{[where, row.location].filter(Boolean).join(' \u00b7 ')}</span>
                )}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-virgilio-muted">
                  {laneWord(row.lane) && <span>{laneWord(row.lane)}</span>}
                  {row.match_score != null && <span className="tabular-nums">Match {row.match_score}</span>}
                  {row.in_place === false && <span className="text-[#B45309]" data-outside>Outside {placesText(list.places ?? [])}</span>}
                  {!savable && <span>Save from the Find page</span>}
                </span>
                {why && <span className="mt-0.5 block text-[12px] leading-[17px]">{why}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      {rows.length > shown.length && (
        <button type="button" className="w-full border-t border-virgilio-border py-1.5 text-[12px] text-virgilio-muted hover:bg-[#FAF9F5]" onClick={() => setShowAll(true)}>
          Show {rows.length - shown.length} more
        </button>
      )}

      <div className="border-t border-virgilio-border px-3 pb-2 pt-2">
        {picking ? (
          <AddToJob inJobs={new Set()} busy={saving} onAdd={save} onCancel={() => setPicking(false)} />
        ) : (
          <div className="flex gap-2">
            <Button className="h-8 flex-1 px-3 text-[12px]" disabled={!chosen.size || saving} onClick={() => setPicking(true)}>
              {saveLabel(chosen.size - skipped)}
            </Button>
            <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={!chosen.size || saving} loading={saving} onClick={() => void save({ kind: 'pool' }, 'the talent pool')}>
              Talent pool
            </Button>
          </div>
        )}
        <StatusLine tone={line?.tone ?? 'muted'}>{line?.text ?? (skipped ? `${skipped} chosen can only be saved from the Find page.` : null)}</StatusLine>
      </div>
    </div>
  )
}
