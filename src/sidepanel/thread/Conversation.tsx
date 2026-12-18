import { useEffect, useRef, useState } from 'react'
import { Button } from '@/ui/Button'
import { GioGlyph } from '@/ui/GioGlyph'
import { Markdown } from '@/ui/Markdown'
import { Check, ChevronDown } from '@/ui/icons'
import { isEnded, stepsOfTurn, workingLine, yesLabel, type AgentQuestion, type RunView, type Step, type Turn } from '@/lib/thread'
import { ListCard } from './ListCard'

function Glyph({ step }: { step: Step }) {
  if (step.state === 'running') return <span className="gio-spinner !h-3 !w-3 !border-[1.5px] text-virgilio-purple" aria-hidden="true" />
  if (step.state === 'failed') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-danger" aria-hidden="true" />
  if (step.state === 'waiting') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-virgilio-purple" aria-hidden="true" />
  return <Check className="h-3 w-3 text-[#1F7A4D]" />
}

/** "Working · 4 steps" that opens to the list; folded once the turn ends. */
function StepsGroup({ steps, running }: { steps: Step[]; running: boolean }) {
  const [open, setOpen] = useState(false)
  const shown = steps.filter((s) => s.kind !== 'list' && s.kind !== 'note')
  if (!shown.length && !running) return null
  const expanded = open || running
  return (
    <div className="text-[12px]" data-steps>
      <button type="button" className="flex items-center gap-1.5 text-virgilio-muted hover:text-virgilio-text" aria-expanded={expanded} onClick={() => setOpen((o) => !o)}>
        {running ? <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" /> : <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-hover ease-out ${expanded ? 'rotate-180' : ''}`} />}
        <span>{workingLine(steps, running)}</span>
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
                {s.detail && !(s.kind === 'ask' && s.state === 'waiting') && <span className="block truncate text-virgilio-muted">{s.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Question({ q, busy, onAnswer }: { q: AgentQuestion; busy: boolean; onAnswer: (yes: boolean, text: string | null) => void }) {
  const [text, setText] = useState('')
  return (
    <div className="gio-arrive rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label="Gio asks">
      <div className="text-[13px] font-medium leading-[18px]">{q.question}</div>
      {q.detail && <div className="mt-1 text-[12px] leading-[17px] text-virgilio-muted">{q.detail}</div>}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Anything to add? (optional)"
        aria-label="Anything to add"
        className="mt-2 h-8 w-full rounded-lg border border-virgilio-border bg-white px-2.5 text-[12px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
      />
      <div className="mt-2 flex gap-2">
        <Button className="h-8 flex-1 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(true, text.trim() || null)}>
          {yesLabel(q)}
        </Button>
        <Button variant="secondary" className="h-8 px-3 text-[12px]" disabled={busy} onClick={() => onAnswer(false, text.trim() || null)}>
          No
        </Button>
      </div>
    </div>
  )
}

function UserBubble({ text, jobs }: { text: string; jobs: Turn['jobs'] }) {
  return (
    <div className="flex justify-end" data-turn-user>
      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-[#F1F0EC] px-3 py-2 text-[13px] leading-[19px]">
        <span className="whitespace-pre-wrap break-words">{text}</span>
        {jobs.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {jobs.map((j) => (
              <span key={j.id} className="inline-flex max-w-full items-center rounded-full border border-virgilio-border bg-white px-2 py-px text-[11px]">
                <span className="truncate">{j.title}</span>
                {j.job_code && <span className="ml-1 shrink-0 text-virgilio-muted">{j.job_code}</span>}
              </span>
            ))}
          </span>
        )}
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
  onAnswer: (yes: boolean, text: string | null) => void
  onRetry: () => void
  onListSaved: (note: string) => void
}

function TurnView({ run, turn, last, busy, error, onAnswer, onRetry, onListSaved }: TurnProps) {
  const steps = stepsOfTurn(run.steps, turn.n)
  const running = last && run.status === 'running' && !error
  const lists = steps.filter((s) => s.kind === 'list' && s.data)
  return (
    <div className="space-y-2.5" data-turn={turn.n}>
      <UserBubble text={turn.text} jobs={turn.jobs} />
      <div className="flex gap-2.5">
        <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center">
          <GioGlyph size={14} />
        </span>
        <div className="min-w-0 flex-1 space-y-2.5">
          <StepsGroup steps={steps} running={running} />
          {lists.map((s) => (
            <ListCard key={s.id} list={s.data!} onSaved={onListSaved} />
          ))}
          {last && run.status === 'waiting' && run.pending && !error && <Question q={run.pending} busy={busy} onAnswer={onAnswer} />}
          {turn.reply && <Markdown source={turn.reply} />}
          {last && error && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className="text-danger">Lost touch with Gio</span>
              <span className="text-virgilio-muted">·</span>
              <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onRetry}>
                Retry
              </button>
            </div>
          )}
          {last && !error && run.status === 'failed' && <div className="text-[13px] text-danger">{run.error ?? 'Gio could not finish.'}</div>}
          {last && !error && run.status === 'stopped' && !turn.reply && <div className="text-[12px] text-virgilio-muted">Stopped</div>}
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
  onAnswer: (yes: boolean, text: string | null) => void
  onRetry: () => void
  onListSaved: (note: string) => void
}

/** The thread: your messages on the right, Gio's work and replies on the left, scrolled to the latest. */
export function Conversation({ run, starting, busy, error, empty, onAnswer, onRetry, onListSaved }: Props) {
  const endRef = useRef<HTMLDivElement>(null)
  const count = (run?.turns.length ?? 0) + (run?.steps.length ?? 0) + (run?.pending ? 1 : 0) + (starting ? 1 : 0)
  const lastReply = run?.turns[run.turns.length - 1]?.reply ?? null
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [count, lastReply, run?.status])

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
          onRetry={onRetry}
          onListSaved={onListSaved}
        />
      ))}
      {starting && (
        <div className="space-y-2.5">
          <UserBubble text={starting.text} jobs={starting.jobs} />
          <div className="flex gap-2.5" aria-busy="true">
            <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center">
              <GioGlyph size={14} />
            </span>
            <div className="flex items-center gap-1.5 text-[12px] text-virgilio-muted">
              <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" />
              Working
            </div>
          </div>
        </div>
      )}
      {run && isEnded(run.status) && run.status === 'done' && !run.turns.length && run.report && <Markdown source={run.report} />}
      <div ref={endRef} />
    </div>
  )
}
