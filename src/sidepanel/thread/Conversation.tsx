import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { GioMark } from '@/ui/GioMark'
import { Markdown } from '@/ui/Markdown'
import { Check, ChevronDown, MousePointer, Plus, Send, Trash } from '@/ui/icons'
import { IconTip } from '@/ui/IconTip'
import { COMPOSE_EVENT, actionSteps, interviewWarning, rejectAnswer, rejectButton, rejectEmailHint, rejectEmailOptions, rejectTitle, undoHint, type PendingReject, type RejectAnswer, type RejectEmail, criteriaAnswer, criteriaButton, criteriaLinesOf, criteriaSource, criteriaTitle, type CriteriaLine, type PendingCriteria, addedToastText, foldedSteps, newAddedSteps, isEnded, planOf, sendCardWords, sendCounter, stepsOfTurn, tagSegments, workingLine, yesLabel, type AgentQuestion, type PendingSend, type QueuedItem, type RunView, type Step, type Turn } from '@/lib/thread'
import { ListCard } from './ListCard'
import { showToast } from '@/ui/Toast'
import { askWorker } from '@/lib/messages'
import { Select } from '@/ui/Field'
import { isUndoing } from './useThread'

function Glyph({ step }: { step: Step }) {
  if (step.state === 'running' && step.kind === 'browser') return <MousePointer className="h-3 w-3 text-virgilio-purple" />
  if (step.state === 'running') return <span className="gio-spinner !h-3 !w-3 !border-[1.5px] text-virgilio-purple" aria-hidden="true" />
  if (step.state === 'failed') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-danger" aria-hidden="true" />
  if (step.state === 'waiting') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-virgilio-purple" aria-hidden="true" />
  if (step.kind === 'send') return <Send className="h-3 w-3 text-[#1F7A4D]" />
  return <Check className="h-3 w-3 text-[#1F7A4D]" />
}

/**
 * The steps, folded by default (Allan, 2026-12-18): one line with what Gio is doing right
 * now and the count; a tap opens the list.
 */
function StepsGroup({ steps, running, progress }: { steps: Step[]; running: boolean; progress: { callId: string | null; text: string } | null }) {
  const [open, setOpen] = useState(false)
  const shown = foldedSteps(steps)
  if (!shown.length && !running) return null
  const expanded = open
  return (
    <div className="text-[13px]" data-steps>
      <button type="button" className="flex max-w-full items-center gap-1.5 text-left text-virgilio-muted hover:text-virgilio-text" aria-expanded={expanded} onClick={() => setOpen((o) => !o)}>
        {running ? <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" /> : <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-hover ease-out ${expanded ? 'rotate-180' : ''}`} />}
        <span className="min-w-0 truncate" data-working-line>{workingLine(steps, running, running ? (progress?.text ?? null) : null)}</span>
        {running && <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform duration-hover ease-out ${expanded ? 'rotate-180' : ''}`} />}
      </button>
      {expanded && shown.length > 0 && (
        <ol className="mt-1.5 space-y-1 pl-0.5" aria-live="polite">
          {shown.map((s) => (
            <li key={s.id} className="gio-arrive flex items-start gap-2 leading-[17px]">
              <span className="mt-[2px] flex h-3 w-3 shrink-0 items-center justify-center">
                <Glyph step={s} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block ${s.state === 'failed' ? 'text-danger' : ''}`}>{s.kind === 'ask' && s.state === 'waiting' ? 'Asking you' : s.label}</span>
                {progress && s.kind === 'browser' && s.state === 'running' && (progress.callId === s.id || !progress.callId) ? (
                  <span className="block truncate text-virgilio-muted" data-progress>{progress.text}</span>
                ) : (
                  s.detail && !(s.kind === 'ask' && s.state === 'waiting') && <span className="block truncate text-virgilio-muted">{s.detail}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/**
 * A choice Gio asks for (which job a search is for): one row per option,
 * Gio's recommendation first and marked, a click answers; the last row
 * ("Another job...") starts writing in the box with the job picker open.
 */
function Choice({ q, busy, onAnswer }: { q: AgentQuestion; busy: boolean; onAnswer: (yes: boolean, text: string | null, choice: number | null) => void }) {
  const options = q.options ?? []
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-1.5" role="group" aria-label="Gio asks" data-choice>
      <div className="px-1.5 pb-1 pt-1.5">
        <div className="text-[14px] font-medium leading-[20px]">{q.question}</div>
        {q.detail && <div className="mt-0.5 text-[13px] leading-[18px] text-virgilio-muted">{q.detail}</div>}
      </div>
      <div className="mt-0.5 flex flex-col">
        {options.map((o, i) => (
          <button
            key={i}
            type="button"
            disabled={busy}
            onClick={() => onAnswer(true, null, i)}
            data-choice-option={i}
            className="gio-pressable flex min-h-9 w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[#F1F0EC] disabled:opacity-50"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[14px] leading-[20px]">{o.label}</span>
                {o.recommended && (
                  <span className="shrink-0 rounded-full bg-[#EDE4FF] px-1.5 text-[10.5px] font-medium leading-[16px] text-virgilio-purple" data-recommended>
                    Recommended
                  </span>
                )}
              </span>
              {o.detail && <span className="block truncate text-[13px] leading-[18px] text-virgilio-muted">{o.detail}</span>}
            </span>
          </button>
        ))}
        {q.other_label && (
          <button
            type="button"
            disabled={busy}
            onClick={() => window.dispatchEvent(new CustomEvent(COMPOSE_EVENT, { detail: { text: '@' } }))}
            data-choice-other
            className="gio-pressable flex min-h-9 w-full items-center rounded-lg px-2 py-1.5 text-left text-[14px] text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text disabled:opacity-50"
          >
            {q.other_label}
          </button>
        )}
      </div>
    </div>
  )
}

function Question({ q, busy, onAnswer }: { q: AgentQuestion; busy: boolean; onAnswer: (yes: boolean, text: string | null, choice: number | null) => void }) {
  const [text, setText] = useState('')
  if (q.options?.length) return <Choice q={q} busy={busy} onAnswer={onAnswer} />
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label="Gio asks">
      <div className="text-[14px] font-medium leading-[20px]">{q.question}</div>
      {q.detail && <div className="mt-1 text-[13px] leading-[18px] text-virgilio-muted">{q.detail}</div>}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Anything to add? (optional)"
        aria-label="Anything to add"
        className="mt-2 h-8 w-full rounded-lg border border-virgilio-border bg-white px-2.5 text-[14px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
      />
      <div className="mt-2 flex gap-2">
        <Button className="h-8 flex-1 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(true, text.trim() || null, null)}>
          {yesLabel(q)}
        </Button>
        <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(false, text.trim() || null, null)}>
          No
        </Button>
      </div>
    </div>
  )
}

/**
 * The draft waiting for your word: the note or message as Gio wrote it, yours
 * to edit, with LinkedIn's limit; Send sends exactly what the box holds, Skip
 * sends nothing and closes the matter for this person.
 */
function SendCard({ p, busy, onAnswer }: { p: PendingSend; busy: boolean; onAnswer: (send: boolean, text: string | null) => void }) {
  const [text, setText] = useState(p.text)
  const box = useRef<HTMLTextAreaElement>(null)
  // The whole note shows, so it can be read before it goes: the box grows to its text (up to 240px, then scrolls).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`
  }, [text])
  const words = sendCardWords(p)
  const counter = sendCounter(text, p.max)
  const empty = !text.trim()
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label={words.title} data-send-card>
      <div className="flex items-center gap-2 text-[14px] font-medium leading-[20px]">
        <Send className="h-3.5 w-3.5 shrink-0 text-virgilio-purple" />
        <span className="min-w-0 truncate">{words.title}</span>
      </div>
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={words.placeholder}
        placeholder={words.placeholder}
        rows={3}
        className="mt-2 w-full resize-none rounded-lg border border-virgilio-border bg-white px-2.5 py-2 text-[14px] leading-[21px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
      />
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] leading-[16px] text-virgilio-muted">
        <span className="min-w-0 truncate">{words.hint}</span>
        <span className={`shrink-0 tabular-nums ${counter.over ? 'font-semibold text-danger' : ''}`} data-counter>{counter.text}</span>
      </div>
      <div className="mt-2 flex gap-2">
        <Button className="h-8 flex-1 px-3 text-[12px]" disabled={busy || empty || counter.over} onClick={() => onAnswer(true, text)} data-send-yes>
          {words.button}
        </Button>
        <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(false, null)} data-send-skip>
          Skip
        </Button>
      </div>
    </div>
  )
}

/**
 * A rejection waiting for your word (1.4.0): who (tick to leave someone out), the
 * reason, the email (in 2 minutes, tomorrow at 9:00 or none) and its template, a note
 * for the team. Reject does exactly what the card shows; Skip rejects nobody.
 */
function RejectCard({ p, busy, onAnswer }: { p: PendingReject; busy: boolean; onAnswer: (yes: boolean, answer: RejectAnswer | null) => void }) {
  const [chosen, setChosen] = useState<string[]>(() => p.people.map((x) => x.candidate_id))
  const [reasonId, setReasonId] = useState<string>(p.reason_id ?? '')
  const [templateId, setTemplateId] = useState<string>(p.template_id ?? '')
  const [email, setEmail] = useState<RejectEmail>(p.email)
  const [note, setNote] = useState(p.note ?? '')
  const [tried, setTried] = useState(false)
  const picked = p.people.filter((x) => chosen.includes(x.candidate_id))
  const options = rejectEmailOptions(p)
  const check = rejectAnswer(p, chosen, reasonId || null, templateId || null, email, note)
  const warning = interviewWarning(picked)
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const pickReason = (id: string) => {
    setReasonId(id)
    // A template tied to the reason takes over, as the Reject dialog does.
    const tied = p.templates.find((t) => t.reason_id === id)
    if (tied) setTemplateId(tied.id)
  }
  const press = () => {
    setTried(true)
    if (check.ok) onAnswer(true, check.answer)
  }
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label={rejectTitle(p, picked.length)} data-reject-card>
      <div className="text-[14px] font-medium leading-[20px]">{rejectTitle(p, picked.length)}</div>
      {p.job_title && <div className="truncate text-[12px] leading-[18px] text-virgilio-muted">{p.job_title}</div>}
      {p.people.length > 1 && (
        <ul className="mt-2 max-h-[180px] divide-y divide-virgilio-border overflow-y-auto rounded-lg border border-virgilio-border" data-reject-people>
          {p.people.map((x) => (
            <li key={x.candidate_id} className="flex items-start gap-2.5 px-2.5 py-1.5">
              <input
                type="checkbox"
                className="mt-[3px] h-[14px] w-[14px] shrink-0 accent-virgilio-purple"
                checked={chosen.includes(x.candidate_id)}
                onChange={() => toggle(x.candidate_id)}
                aria-label={`Reject ${x.name}`}
                disabled={busy}
              />
              <span className="min-w-0 flex-1 text-[13px] leading-[18px]">
                <span className="block truncate font-medium">{x.name}</span>
                <span className="block truncate text-virgilio-muted">{[x.stage_name, x.upcoming_interviews ? (x.upcoming_interviews === 1 ? '1 interview coming up' : `${x.upcoming_interviews} interviews coming up`) : null].filter(Boolean).join(' \u00b7 ')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {p.people.length === 1 && p.people[0].stage_name && <div className="mt-0.5 truncate text-[12px] leading-[18px] text-virgilio-muted">{p.people[0].stage_name}</div>}
      {p.skipped.length > 0 && (
        <div className="mt-1.5 text-[12px] leading-[17px] text-virgilio-muted" data-reject-skipped>
          Not on this card: {p.skipped.map((x) => `${x.name} (${x.why})`).join(', ')}
        </div>
      )}

      <label className="mt-2.5 block text-[12px] font-medium text-virgilio-muted" htmlFor={`reason-${p.id}`}>Reason</label>
      <Select id={`reason-${p.id}`} className="mt-1 h-8" value={reasonId} disabled={busy} onChange={(e) => pickReason(e.target.value)} aria-invalid={tried && !reasonId} data-reject-reason>
        <option value="">Pick a reason</option>
        {p.reasons.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </Select>

      <div className="mt-2.5 text-[12px] font-medium text-virgilio-muted" id={`email-${p.id}`}>Rejection email</div>
      <div className="mt-1 flex rounded-lg bg-[#ECEAE2] p-[3px]" role="radiogroup" aria-labelledby={`email-${p.id}`} data-reject-email>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={email === o.value}
            disabled={busy || o.disabled}
            onClick={() => setEmail(o.value)}
            data-email={o.value}
            className={`min-w-0 flex-auto truncate whitespace-nowrap rounded-[7px] px-2 py-1 text-[12px] font-medium leading-[18px] ${email === o.value ? 'bg-noir text-white' : 'text-[#5A6072] hover:text-virgilio-text'} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {email !== 'none' && p.templates.length > 0 && (
        <Select className="mt-1.5 h-8" value={templateId} disabled={busy} onChange={(e) => setTemplateId(e.target.value)} aria-label="Email template" data-reject-template>
          <option value="">Pick the email</option>
          {p.templates.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      )}
      <div className="mt-1 min-h-[17px] text-[11.5px] leading-[17px] text-virgilio-muted" data-reject-hint>{rejectEmailHint(p, email, picked)}</div>

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note for the team (optional)"
        aria-label="Note for the team"
        rows={2}
        disabled={busy}
        className="mt-1.5 w-full resize-none rounded-lg border border-virgilio-border bg-white px-2.5 py-1.5 text-[13px] leading-[19px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
      />
      {warning && <div className="mt-1 text-[12px] leading-[17px] text-[#9A5B00]" data-reject-warning>{warning}</div>}
      <div className="mt-1 min-h-[18px] text-[12px] leading-[18px] text-danger" role="status" aria-live="polite">{tried && !check.ok ? check.why : ''}</div>
      <div className="mt-1 flex gap-2">
        <Button variant="danger" className="h-8 flex-1 px-3 text-[12px]" disabled={busy || !picked.length} onClick={press} data-reject-yes>
          {rejectButton(picked.length)}
        </Button>
        <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(false, null)} data-reject-skip>
          Skip
        </Button>
      </div>
    </div>
  )
}

/**
 * What a step changed in Gio ATS, with its Undo (1.4.0): "Moved 3 to Interview · Undo".
 * Once undone the line says what came back and the button goes.
 */
function ActionLine({ step, onUndo }: { step: Step; onUndo: (stepId: string) => void }) {
  const busy = isUndoing(step.id)
  if (!step.undo) return null
  return (
    <div className="flex items-start gap-2 rounded-lg border border-virgilio-border bg-white px-2.5 py-1.5 text-[13px] leading-[18px]" data-action-line={step.undo.kind}>
      <span className="mt-[3px] flex h-3 w-3 shrink-0 items-center justify-center">{step.undone ? <span className="block h-1.5 w-1.5 rounded-full bg-[#8A8F9E]" aria-hidden="true" /> : <Check className="h-3 w-3 text-[#1F7A4D]" />}</span>
      <span className={`min-w-0 flex-1 break-words ${step.undone ? 'text-virgilio-muted' : ''}`}>{step.detail ?? step.label}</span>
      {!step.undone && (
        <Button variant="ghost" className="-my-1 h-7 shrink-0 px-2 text-[12px]" loading={busy} disabled={busy} onClick={() => onUndo(step.id)} aria-label={undoHint(step.undo)} data-undo>
          Undo
        </Button>
      )}
    </div>
  )
}

/** Your message, with each tagged job in blue inside the sentence. */
function UserBubble({ text, jobs }: { text: string; jobs: Turn['jobs'] }) {
  const segments = tagSegments(text, jobs)
  return (
    <div className="flex justify-end" data-turn-user>
      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-[#F1F0EC] px-3.5 py-2 text-[15px] leading-[22px]">
        <span className="whitespace-pre-wrap break-words">
          {segments.map((seg, i) =>
            seg.tag ? (
              <span key={i} className="font-medium text-virgilio-blue" data-tag>
                {seg.text}
              </span>
            ) : (
              <span key={i}>{seg.text}</span>
            ),
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * A message written while Gio works (1.4.1): greyed until Gio reads it at its next step.
 * Edit puts it back in the box; Remove drops it; Send now (only while a card waits for you)
 * sends it as your answer. The box's placeholder says when Gio reads it.
 */
function QueuedBubble({ item, waitingOnYou, onEdit, onRemove, onSendNow }: { item: QueuedItem; waitingOnYou: boolean; onEdit: () => void; onRemove: () => void; onSendNow: () => void }) {
  const segments = tagSegments(item.text, item.jobs)
  return (
    <div className="flex flex-col items-end gap-1" data-queued>
      <div className="max-w-[88%] rounded-2xl rounded-br-md border border-dashed border-virgilio-border bg-white px-3.5 py-2 text-[15px] leading-[22px] text-virgilio-muted">
        <span className="whitespace-pre-wrap break-words">
          {segments.map((seg, i) => (
            <span key={i} className={seg.tag ? 'font-medium' : undefined}>
              {seg.text}
            </span>
          ))}
        </span>
      </div>
      <div className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-virgilio-muted">
        <span>Queued</span>
        {waitingOnYou && (
          <>
            <span aria-hidden="true">{'\u00b7'}</span>
            <button type="button" className="font-medium text-virgilio-text underline-offset-2 hover:underline" onClick={onSendNow} data-queued-send>
              Send now
            </button>
          </>
        )}
        <span aria-hidden="true">{'\u00b7'}</span>
        <button type="button" className="font-medium text-virgilio-text underline-offset-2 hover:underline" onClick={onEdit} data-queued-edit>
          Edit
        </button>
        <span aria-hidden="true">{'\u00b7'}</span>
        <button type="button" className="font-medium text-virgilio-text underline-offset-2 hover:underline" onClick={onRemove} data-queued-remove>
          Remove
        </button>
      </div>
    </div>
  )
}

interface TurnProps {
  run: RunView
  turn: Turn
  last: boolean
  busy: boolean
  error: string | null
  onAnswer: (yes: boolean, text: string | null, choice: number | null) => void
  onSend: (send: boolean, text: string | null) => void
  onReject: (yes: boolean, answer: RejectAnswer | null) => void
  onCriteria: (answer: CriteriaReply) => void
  onUndo: (stepId: string) => void
  onRetry: () => void
  onListSaved: (note: string) => void
  progress: { callId: string | null; text: string } | null
}

type CriteriaReply = { items: Array<{ key: string; body: string; level: 'must' | 'prefer'; on: boolean; removed: boolean }> }

/** A textarea that grows with its words (to 4 lines), so a criterion reads whole. */
function GrowText({ value, onChange, disabled, label, autoFocus }: { value: string; onChange: (v: string) => void; disabled: boolean; label: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 4 * 19 + 10)}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      aria-label={label}
      maxLength={400}
      className="block w-full resize-none rounded-md border border-virgilio-border bg-white px-2 py-1 text-[13px] leading-[19px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
      placeholder="Write what a profile should show"
    />
  )
}

/**
 * What Gio will check (1.5.0): the search's criteria before it searches. Virgilio's standing
 * criteria can be set aside for this search; the job's own and Gio's suggestions can be
 * reworded, made a must or a preference, or removed; you can add your own. Use these saves them
 * for the job, so the next search on it starts from them.
 */
function CriteriaCard({ p, busy, onAnswer }: { p: PendingCriteria; busy: boolean; onAnswer: (answer: CriteriaReply) => void }) {
  const [lines, setLines] = useState<CriteriaLine[]>(() => criteriaLinesOf(p))
  const [tried, setTried] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  const check = criteriaAnswer(lines)
  const patch = (key: string, change: Partial<CriteriaLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)))
  const add = () => {
    const key = `own_${Date.now().toString(36)}`
    setLines((ls) => [...ls, { key, body: '', level: 'must', on: true, removed: false, scope: 'own', editable: true }])
    setFresh(key)
  }
  const press = () => {
    setTried(true)
    if (check.ok) onAnswer(check.answer)
  }
  const shown = lines.filter((l) => !(l.scope === 'own' && l.removed))
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label={criteriaTitle(p)} data-criteria-card>
      <div className="text-[14px] font-medium leading-[20px]">{criteriaTitle(p)}</div>
      <div className="text-[12px] leading-[17px] text-virgilio-muted">Gio checks everyone against these before saving them. A must leaves out who fails it; a preference only weighs in.</div>
      <ul className="mt-2 space-y-1.5" data-criteria-lines>
        {shown.map((l) => {
          const off = !l.on || l.removed
          return (
            <li key={l.key} className={`rounded-lg border border-virgilio-border px-2.5 py-2 ${off ? 'bg-[#FAF9F5]' : ''}`} data-criterion={l.key} data-off={off || undefined}>
              {l.removed ? (
                <div className="flex items-center gap-2 text-[12px] text-virgilio-muted">
                  <span className="min-w-0 flex-1 truncate line-through">{l.body}</span>
                  <button type="button" className="shrink-0 font-medium text-virgilio-text underline-offset-2 hover:underline" disabled={busy} onClick={() => patch(l.key, { removed: false })} data-criterion-undo>
                    Undo
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {l.editable ? (
                        <GrowText value={l.body} onChange={(v) => patch(l.key, { body: v })} disabled={busy} label="Criterion" autoFocus={fresh === l.key} />
                      ) : (
                        <div className={`text-[13px] leading-[19px] ${off ? 'text-virgilio-muted' : ''}`}>{l.body}</div>
                      )}
                    </div>
                    {l.scope !== 'playbook' && l.editable && (
                      <IconTip label="Remove">
                        <button
                          type="button"
                          aria-label="Remove"
                          className="gio-pressable mt-[1px] flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-virgilio-muted hover:bg-[#F1F0EC] hover:text-[#0d0d09]"
                          disabled={busy}
                          onClick={() => (l.scope === 'own' && !l.body.trim() ? setLines((ls) => ls.filter((x) => x.key !== l.key)) : patch(l.key, { removed: true }))}
                          data-criterion-remove
                        >
                          <Trash className="h-[14px] w-[14px]" />
                        </button>
                      </IconTip>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    {l.editable ? (
                      <div className="flex rounded-md bg-[#ECEAE2] p-[2px]" role="radiogroup" aria-label="Must or preference" data-criterion-level>
                        {(['must', 'prefer'] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={l.level === v}
                            disabled={busy}
                            onClick={() => patch(l.key, { level: v })}
                            className={`whitespace-nowrap rounded-[5px] px-2 text-[11.5px] font-medium leading-[20px] ${l.level === v ? 'bg-noir text-white' : 'text-[#5A6072] hover:text-virgilio-text'}`}
                          >
                            {v === 'must' ? 'Must' : 'Prefer'}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className={`rounded-md px-1.5 text-[11.5px] font-medium leading-[20px] ${l.level === 'must' ? 'bg-[#EDE4FF] text-[#5B21B6]' : 'bg-[#F1F0EC] text-[#5A6072]'}`}>{l.level === 'must' ? 'Must' : 'Prefer'}</span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-virgilio-muted">{criteriaSource(l)}</span>
                    {l.scope === 'playbook' && (
                      <button type="button" className="shrink-0 text-[12px] font-medium underline-offset-2 hover:underline" disabled={busy} onClick={() => patch(l.key, { on: !l.on })} data-criterion-toggle>
                        {l.on ? 'Not for this search' : 'Use it'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {p.can_add && (
        <button type="button" className="mt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-virgilio-muted hover:text-virgilio-text" disabled={busy} onClick={add} data-criteria-add>
          <Plus className="h-[14px] w-[14px]" />
          Add a criterion
        </button>
      )}
      <div className="mt-1 min-h-[18px] text-[12px] leading-[18px] text-danger" role="status" aria-live="polite">{tried && !check.ok ? check.why : ''}</div>
      <Button className="h-8 w-full px-3 text-[12px]" disabled={busy} onClick={press} data-criteria-yes>
        {criteriaButton(check.ok ? check.count : lines.filter((l) => l.on && !l.removed).length)}
      </Button>
    </div>
  )
}

function TurnView({ run, turn, last, busy, error, onAnswer, onSend, onReject, onCriteria, onUndo, onRetry, onListSaved, progress }: TurnProps) {
  const steps = stepsOfTurn(run.steps, turn.n)
  const running = last && run.status === 'running' && !error
  const lists = steps.filter((s) => s.kind === 'list' && s.data)
  return (
    <div className="space-y-2.5" data-turn={turn.n}>
      <UserBubble text={turn.text} jobs={turn.jobs} />
      <div className="flex gap-2.5">
        <GioMark working={!!running} />
        <div className="min-w-0 flex-1 space-y-2.5">
          {planOf(steps) && (
            <div className="text-[14px] leading-[21px] text-virgilio-muted" data-plan>
              {planOf(steps)}
            </div>
          )}
          <StepsGroup steps={steps} running={running} progress={last ? progress : null} />
          {lists.map((s) => (
            <ListCard key={s.id} list={s.data!} runId={run.id} onSaved={onListSaved} />
          ))}
          {actionSteps(steps).map((s) => (
            <ActionLine key={s.id} step={s} onUndo={onUndo} />
          ))}
          {last && run.status === 'waiting' && run.pending?.kind === 'ask' && !error && <Question q={run.pending} busy={busy} onAnswer={onAnswer} />}
          {last && run.status === 'waiting' && run.pending?.kind === 'send' && !error && <SendCard key={run.pending.id} p={run.pending} busy={busy} onAnswer={onSend} />}
          {last && run.status === 'waiting' && run.pending?.kind === 'reject' && !error && <RejectCard key={run.pending.id} p={run.pending} busy={busy} onAnswer={onReject} />}
          {last && run.status === 'waiting' && run.pending?.kind === 'criteria' && !error && <CriteriaCard key={run.pending.id} p={run.pending} busy={busy} onAnswer={onCriteria} />}
          {turn.reply && <Markdown source={turn.reply} />}
          {last && error && (
            <div className="flex items-center gap-2 text-[14px]">
              <span className="text-danger">Lost touch with Gio</span>
              <span className="text-virgilio-muted">·</span>
              <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onRetry}>
                Retry
              </button>
            </div>
          )}
          {last && !error && run.status === 'failed' && <div className="text-[14px] text-danger">{run.error ?? 'Gio could not finish.'}</div>}
          {last && !error && run.status === 'stopped' && !turn.reply && <div className="text-[13px] text-virgilio-muted">Stopped</div>}
        </div>
      </div>
    </div>
  )
}

interface Props {
  run: RunView | null
  starting: { text: string; jobs: Turn['jobs'] } | null
  busy: boolean
  error: string | null
  empty: JSX.Element
  onAnswer: (yes: boolean, text: string | null, choice: number | null) => void
  onSend: (send: boolean, text: string | null) => void
  onReject: (yes: boolean, answer: RejectAnswer | null) => void
  onCriteria: (answer: CriteriaReply) => void
  onUndo: (stepId: string) => void
  onRetry: () => void
  onListSaved: (note: string) => void
  progress: { callId: string | null; text: string } | null
  queue: QueuedItem[]
  waitingOnYou: boolean
  onEditQueued: (id: string) => void
  onUnqueue: (id: string) => void
  onSendQueued: () => void
}

/** The thread: your messages on the right, Gio's work and replies on the left, scrolled to the latest. */
export function Conversation({ run, starting, busy, error, empty, onAnswer, onSend, onReject, onCriteria, onUndo, onRetry, onListSaved, progress, queue, waitingOnYou, onEditQueued, onUnqueue, onSendQueued }: Props) {
  const endRef = useRef<HTMLDivElement>(null)
  const count = (run?.turns.length ?? 0) + (run?.steps.length ?? 0) + (run?.pending ? 1 : 0) + (starting ? 1 : 0) + queue.length
  const lastReply = run?.turns[run.turns.length - 1]?.reply ?? null
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [count, lastReply, run?.status])

  // Gio's own saves get the same toast as the card's: only steps that finish while you watch,
  // never the ones already there when a conversation opens.
  const seen = useRef<{ runId: string | null; ids: Set<string> }>({ runId: null, ids: new Set() })
  useEffect(() => {
    if (!run) return
    if (seen.current.runId !== run.id) {
      // A conversation started a moment ago is live; one opened from the list is history.
      const live = Date.now() - Date.parse(run.created_at) < 2 * 60_000
      seen.current = { runId: run.id, ids: new Set(live ? [] : run.steps.filter((st) => st.added).map((st) => st.id)) }
      if (!live) return
    }
    const fresh = newAddedSteps(run.steps, seen.current.ids)
    for (const st of fresh) seen.current.ids.add(st.id)
    const last = fresh[fresh.length - 1]
    if (!last?.added) return
    const { count: n, names, label, job_id } = last.added
    showToast({ text: addedToastText(n, names, label), action: job_id ? { label: 'Open job', onClick: () => void askWorker({ type: 'open', url: `/jobs/${job_id}` }) } : undefined })
  }, [run])

  if (!run && !starting) return empty

  return (
    <div className="space-y-4 px-4 py-4" aria-live="polite">
      {run?.turns.map((t, i) => (
        <TurnView
          key={t.n}
          run={run}
          turn={t}
          last={i === run.turns.length - 1}
          busy={busy}
          error={error}
          onAnswer={onAnswer}
          onSend={onSend}
          onReject={onReject}
          onCriteria={onCriteria}
          onUndo={onUndo}
          onRetry={onRetry}
          onListSaved={onListSaved}
          progress={progress}
        />
      ))}
      {starting && (
        <div className="space-y-2.5">
          <UserBubble text={starting.text} jobs={starting.jobs} />
          <div className="flex gap-2.5" aria-busy="true">
            <GioMark working />
            <div className="mt-[3px] flex h-[22px] items-center text-[12px] text-virgilio-muted">Working</div>
          </div>
        </div>
      )}
      {run && isEnded(run.status) && run.status === 'done' && !run.turns.length && run.report && <Markdown source={run.report} />}
      {queue.map((q) => (
        <QueuedBubble key={q.id} item={q} waitingOnYou={waitingOnYou} onEdit={() => onEditQueued(q.id)} onRemove={() => onUnqueue(q.id)} onSendNow={onSendQueued} />
      ))}
      <div ref={endRef} />
    </div>
  )
}
