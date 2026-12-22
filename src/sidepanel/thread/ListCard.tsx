import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/ui/Button'
import { StatusLine } from '@/ui/Field'
import { SAVE_PROGRESS, askWorker } from '@/lib/messages'
import type { AddTarget } from '@/lib/api'
import { linkedinUrl, saveSummaryText, type SaveOutcome, type SaveRow } from '@/lib/browser'
import { Linkedin } from '@/ui/icons'
import { GioGlyph } from '@/ui/GioGlyph'
import { showToast } from '@/ui/Toast'
import { LANE_LABEL, type FindLane } from '@/lib/find'
import { addedToastText, alreadyToastText, canSaveRow, chunkRows, defaultChosen, toastLabel, listCount, orderedRows, placesText, rowLaneText, rowOpenTarget, rowOutcomeText, saveLabel, saveRowOf, splitRows, verdictMark, verdictWord, type ListData, type ListRow, type RowCheck } from '@/lib/thread'
import { ChevronDown } from '@/ui/icons'
import { AddToJob } from '../profile/AddToJob'

interface Props {
  list: ListData
  /** The conversation the card belongs to: its tab and its limits serve the save. */
  runId: string
  /** After a save: the words for the thread, so Gio knows. */
  onSaved: (note: string) => void
}

/**
 * A person's criteria, one short line each (1.5.0): the check before saving when there was one,
 * else the list check. Someone who didn't make it leads with why.
 */
function checkLines(row: ListRow, outcome: SaveOutcome | undefined) {
  const checks: RowCheck[] = outcome?.check?.checks?.length ? outcome.check.checks : row.checks ?? []
  const why = outcome?.status === 'held' ? outcome.check?.reason ?? null : row.out ?? null
  if (!checks.length && !why) return null
  return (
    <span className="mt-0.5 block space-y-px" data-row-checks={row.key}>
      {why && !checks.length && <span className="block text-[12px] leading-[17px] text-[#9A5B00]" data-row-out={row.key}>{why}</span>}
      {checks.slice(0, 4).map((c, i) => (
        <span key={i} className="flex min-w-0 items-baseline gap-1.5 text-[11.5px] leading-[16px] text-virgilio-muted" title={`${verdictWord(c.verdict)}: ${c.body}`}>
          <span className={`w-3 shrink-0 text-center font-semibold ${c.verdict === 'met' ? 'text-[#0B7A52]' : c.verdict === 'not_met' ? 'text-[#B42318]' : 'text-[#8A8F9E]'}`} aria-label={verdictWord(c.verdict)}>{verdictMark(c.verdict)}</span>
          <span className={`min-w-0 flex-1 ${c.verdict === 'not_met' ? 'break-words' : 'truncate'}`}>{c.verdict === 'unknown' && !outcome?.check ? `${c.body} \u00b7 checked when saved` : c.evidence || c.body}</span>
        </span>
      ))}
    </span>
  )
}

function laneWord(lane: string | null): string | null {
  if (!lane) return null
  return LANE_LABEL[lane as FindLane] ?? null
}

/**
 * A shortlist Gio built: the rows with Gio's picks first and why, a LinkedIn
 * icon to check each one, checkboxes to choose, and Save to a job and stage.
 * Saving is in full (2026-12-18): each new person's profile is opened, read
 * and saved with LinkedIn's PDF as their resume, so Gio Fit has what it needs.
 */
export function ListCard({ list, runId, onSaved }: Props) {
  const rows = useMemo(() => orderedRows(list), [list])
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(defaultChosen(rows)))
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [line, setLine] = useState<{ text: string; tone: 'muted' | 'danger' | 'ok' } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const [outcomes, setOutcomes] = useState<Record<string, SaveOutcome>>({})
  // Where the last save went: Save anyway sends someone there (1.5.0).
  const [lastTarget, setLastTarget] = useState<{ target: AddTarget; label: string } | null>(null)
  const [showOut, setShowOut] = useState(false)

  useEffect(() => {
    const onMessage = (m: { type?: string; listId?: string; text?: string | null }) => {
      if (m?.type === SAVE_PROGRESS && m.listId === list.project_id) setProgress(m.text ?? null)
    }
    chrome.runtime.onMessage.addListener(onMessage)
    return () => chrome.runtime.onMessage.removeListener(onMessage)
  }, [list.project_id])

  const groups = splitRows(rows, (k) => outcomes[k]?.status === 'held')
  const shown = showAll ? groups.kept : groups.kept.slice(0, Math.max(5, groups.kept.filter((r) => r.picked).length))
  const skipped = rows.filter((r) => chosen.has(r.row.key) && !canSaveRow(r.row)).length

  const toggle = (key: string) => {
    setChosen((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })
  }

  const save = (target: AddTarget, label: string) => saveRows(rows.filter((r) => chosen.has(r.row.key) && canSaveRow(r.row)).map((r) => saveRowOf(r.row)), target, label)

  /** Save anyway: someone the check held back, to where the last save went, with the check they didn't pass. */
  const saveAnyway = (row: ListRow) => {
    const o = outcomes[row.key]
    if (!lastTarget || !o?.check) return
    void saveRows([{ ...saveRowOf(row), check_id: o.check.id, override: true }], lastTarget.target, lastTarget.label)
  }

  const saveRows = async (toSave: SaveRow[], target: AddTarget, label: string) => {
    setLastTarget({ target, label })
    setSaving(true)
    setStopping(false)
    setLine(null)
    const all: SaveOutcome[] = []
    let reason: string | null = null
    let failed: string | null = null
    // A few at a time: each batch is one request the worker finishes on its own.
    for (const batch of chunkRows(toSave)) {
      const res = await askWorker<{ outcomes: SaveOutcome[]; reason: string | null }>({ type: 'save.profiles', runId, listId: list.project_id, rows: batch, target, label })
      if (!res.ok) {
        failed = res.error
        break
      }
      all.push(...res.data.outcomes)
      setOutcomes((o) => ({ ...o, ...Object.fromEntries(res.data.outcomes.map((x) => [x.key, x])) }))
      // Who the check held back comes off the ticks: Save anyway is theirs to press.
      const heldKeys = res.data.outcomes.filter((x) => x.status === 'held').map((x) => x.key)
      if (heldKeys.length) setChosen((c) => new Set([...c].filter((k) => !heldKeys.includes(k))))
      if (res.data.reason) reason = res.data.reason
      if (res.data.outcomes.some((x) => x.status === 'not_run')) break
    }
    setSaving(false)
    setProgress(null)
    setPicking(false)
    const text = all.length ? saveSummaryText(all, label) : failed ?? `Nothing saved to ${label}`
    const tone = failed && !all.some((o) => o.status === 'saved' || o.status === 'already') ? 'danger' : all.some((o) => o.status === 'saved') ? 'ok' : 'muted'
    setLine({ text: [text, reason, failed && all.length ? failed : null].filter(Boolean).join(' \u00b7 '), tone })
    if (all.length) onSaved(text)
    const saved = all.filter((o) => o.status === 'saved')
    const where = toastLabel(target, label)
    const jobId = target.kind === 'job' ? target.job_id : null
    const action = jobId ? { label: 'Open job', onClick: () => void askWorker({ type: 'open', url: `/jobs/${jobId}` }) } : undefined
    if (saved.length) showToast({ text: addedToastText(saved.length, saved.map((o) => o.name), where), action })
    else if (all.some((o) => o.status === 'already')) showToast({ text: alreadyToastText(where), action })
  }

  // The worker refuses anything that isn't Gio or LinkedIn: say so rather than do nothing.
  const open = async (url: string, name: string, where: string) => {
    const res = await askWorker({ type: 'open', url })
    if (!res.ok) showToast({ text: `Couldn't open ${name} ${where}` })
  }

  const stop = () => {
    setStopping(true)
    void askWorker({ type: 'save.stop' })
  }

  const renderRow = ({ row, why, picked }: { row: ListRow; why: string | null; picked: boolean }) => {
          const where = [row.title, row.company].filter(Boolean).join(' at ')
          const savable = canSaveRow(row)
          const target = rowOpenTarget(row, list, linkedinUrl)
          const laneText = rowLaneText(row, list, laneWord)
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
                  {target?.kind === 'gio' && (
                    <button
                      type="button"
                      aria-label={`Open ${row.name} in Gio ATS`}
                      title={`Open ${row.name} in Gio ATS`}
                      data-row-gio={row.key}
                      className="gio-pressable ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-virgilio-muted hover:bg-[#F1F0EC] hover:text-[#0d0d09]"
                      onClick={() => void open(target.url, row.name, 'in Gio ATS')}
                    >
                      <GioGlyph size={14} style={{ color: 'inherit' }} />
                    </button>
                  )}
                  {target?.kind === 'linkedin' && (
                    <button
                      type="button"
                      aria-label={`Open ${row.name} on LinkedIn`}
                      title={`Open ${row.name} on LinkedIn`}
                      data-row-linkedin={row.key}
                      className="gio-pressable ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-virgilio-muted hover:bg-[#F1F0EC] hover:text-[#0A66C2]"
                      onClick={() => void open(target.url, row.name, 'on LinkedIn')}
                    >
                      <Linkedin className="h-[14px] w-[14px]" />
                    </button>
                  )}
                </span>
                {(where || row.location) && (
                  <span className="block truncate text-[12px] text-virgilio-muted">{[where, row.location].filter(Boolean).join(' \u00b7 ')}</span>
                )}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-virgilio-muted">
                  {laneText && <span data-row-lane={row.key}>{laneText}</span>}
                  {row.match_score != null && <span className="tabular-nums">Match {row.match_score}</span>}
                  {row.in_place === false && <span className="text-[#B45309]" data-outside>Outside {placesText(list.places ?? [])}</span>}
                  {!savable && <span>Save from the Find page</span>}
                  {outcomes[row.key] && (
                    <span className={outcomes[row.key].status === 'failed' ? 'text-virgilio-danger' : outcomes[row.key].status === 'not_run' ? '' : outcomes[row.key].status === 'held' ? 'text-[#9A5B00]' : 'text-[#0B7A52]'} data-row-outcome={row.key}>
                      {rowOutcomeText(outcomes[row.key])}
                    </span>
                  )}
                </span>
                {why && <span className="mt-0.5 block text-[12px] leading-[17px]">{why}</span>}
                {checkLines(row, outcomes[row.key])}
                {outcomes[row.key]?.status === 'held' && lastTarget && (
                  <button type="button" className="mt-1 text-[12px] font-medium underline-offset-2 hover:underline" disabled={saving} onClick={() => saveAnyway(row)} data-save-anyway={row.key}>
                    Save anyway
                  </button>
                )}
              </span>
            </li>
          )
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
        <button type="button" className="shrink-0 text-[12px] font-medium underline-offset-2 hover:underline" onClick={() => void open(list.url, 'the search', list.source === 'page' ? 'on LinkedIn' : 'in Gio')}>
          {list.source === 'page' ? 'Open on LinkedIn' : 'Open in Gio'}
        </button>
      </div>

      <ul className="mt-2 divide-y divide-virgilio-border border-t border-virgilio-border">
        {shown.map(renderRow)}
      </ul>
      {groups.kept.length > shown.length && (
        <button type="button" className="w-full border-t border-virgilio-border py-1.5 text-[12px] text-virgilio-muted hover:bg-[#FAF9F5]" onClick={() => setShowAll(true)}>
          Show {groups.kept.length - shown.length} more
        </button>
      )}
      {groups.out.length > 0 && (
        <div className="border-t border-virgilio-border" data-list-out>
          <button
            type="button"
            className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[12px] font-medium text-virgilio-muted hover:bg-[#FAF9F5]"
            aria-expanded={showOut}
            onClick={() => setShowOut((v) => !v)}
            data-list-out-toggle
          >
            <ChevronDown className={`gio-disclosure-chevron h-[14px] w-[14px] ${showOut ? '' : '-rotate-90'}`} />
            Didn’t make it ({groups.out.length})
          </button>
          {showOut && <ul className="divide-y divide-virgilio-border border-t border-virgilio-border bg-[#FAF9F5]">{groups.out.map(renderRow)}</ul>}
        </div>
      )}

      <div className="border-t border-virgilio-border px-3 pb-2 pt-2">
        {saving ? (
          <div className="flex items-center gap-2" data-save-progress>
            <span className="gio-spinner h-[13px] w-[13px] shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[12px] text-virgilio-muted">{stopping ? 'Stopping after this person\u2026' : progress ?? 'Saving\u2026'}</span>
            <Button variant="secondary" className="h-7 px-2.5 text-[12px]" disabled={stopping} onClick={stop}>
              Stop
            </Button>
          </div>
        ) : picking ? (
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
