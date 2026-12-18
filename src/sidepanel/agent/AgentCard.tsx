import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Eyebrow, StatusLine } from '@/ui/Field'
import { Markdown } from '@/ui/Markdown'
import { ArrowUp, Check, Zap } from '@/ui/icons'
import { AGENT_EXAMPLES, agentStarters, runContext, statusText, yesLabel, type AgentQuestion, type RunView, type Step } from '@/lib/agent'
import type { CandidateView, LinkedinPerson } from '@/lib/api'
import { useAgentRun } from './useAgentRun'

function GoalPill({ goal, sweeping }: { goal: string; sweeping: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-lg border border-virgilio-border bg-[#FAFAF8] px-3 py-2 text-[13px] leading-[18px] ${sweeping ? 'gio-sweep' : ''}`}>
      <span className="line-clamp-3">{goal}</span>
    </div>
  )
}

function Glyph({ step }: { step: Step }) {
  if (step.state === 'running') return <span className="gio-spinner !h-3 !w-3 !border-[1.5px] text-virgilio-purple" aria-hidden="true" />
  if (step.state === 'failed') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-danger" aria-hidden="true" />
  if (step.state === 'waiting') return <span className="block h-3 w-3 rounded-full border-[1.5px] border-virgilio-purple" aria-hidden="true" />
  return <Check className="h-3 w-3 text-[#1F7A4D]" />
}

function Steps({ steps }: { steps: Step[] }) {
  if (!steps.length) return null
  return (
    <ol className="mt-3 space-y-1.5" aria-live="polite">
      {steps.map((s) => (
        <li key={s.id} className="gio-arrive flex items-start gap-2 text-[13px] leading-[18px]">
          <span className="mt-[3px] flex h-3 w-3 shrink-0 items-center justify-center">
            <Glyph step={s} />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block ${s.state === 'failed' ? 'text-danger' : ''}`}>{s.kind === 'ask' && s.state === 'waiting' ? 'Asking you' : s.label}</span>
            {s.detail && !(s.kind === 'ask' && s.state === 'waiting') && <span className="block truncate text-[12px] text-virgilio-muted">{s.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Question({ q, busy, onAnswer }: { q: AgentQuestion; busy: boolean; onAnswer: (yes: boolean, text: string | null) => void }) {
  const [text, setText] = useState('')
  return (
    <div className="gio-arrive mt-3 rounded-xl border border-virgilio-purple/40 bg-white p-3" role="group" aria-label="Gio asks">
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

function Run({ run, busy, error, onAnswer, onRetry, onAgain }: { run: RunView; busy: boolean; error: string | null; onAnswer: (yes: boolean, text: string | null) => void; onRetry: () => void; onAgain: () => void }) {
  const ended = run.status === 'done' || run.status === 'stopped' || run.status === 'failed'
  return (
    <div>
      <GoalPill goal={run.goal} sweeping={!ended && !error} />
      <Steps steps={run.steps} />
      {run.status === 'waiting' && run.pending && !error && <Question q={run.pending} busy={busy} onAnswer={onAnswer} />}
      {run.status === 'running' && !error && (
        <div className="mt-2 flex items-center gap-2 text-[12px] text-virgilio-muted" aria-busy="true">
          <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" />
          {run.steps.length ? 'Gio is thinking about the next step\u2026' : 'Gio is reading what it has\u2026'}
        </div>
      )}
      {run.status === 'done' && run.report && (
        <div className="gio-arrive mt-3 rounded-xl bg-[#F1F0EC] px-3 py-2.5">
          <Markdown source={run.report} />
        </div>
      )}
      {error ? (
        <div className="mt-2 flex items-center gap-2 text-[13px]">
          <span className="text-danger">Lost touch with Gio</span>
          <span className="text-virgilio-muted">·</span>
          <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : run.status === 'failed' ? (
        <div className="mt-2 flex items-center gap-2 text-[13px]">
          <span className="text-danger">{run.error ?? 'Gio could not finish.'}</span>
          {run.id === '' || run.steps.length === 0 ? (
            <>
              <span className="text-virgilio-muted">·</span>
              <button type="button" className="shrink-0 font-medium underline-offset-2 hover:underline" onClick={onAgain}>
                Try again
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <StatusLine>{ended ? statusText(run) : null}</StatusLine>
      )}
    </div>
  )
}

interface Props {
  person: LinkedinPerson | null
  candidate: CandidateView | null
  url: string | null
  /** Off a profile the card opens with a goal box; on one, with starters. */
  onProfile: boolean
}

/** "Let Gio work": a goal, Gio's steps as it goes, its questions, its report. */
export function AgentCard({ person, candidate, url, onProfile }: Props) {
  const { state, start, answer, stop, resume, clear } = useAgentRun()
  const [draft, setDraft] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const starting = state.phase === 'starting'
  useEffect(() => {
    if (starting) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [starting])

  const ready = !onProfile || !!person || !!candidate
  const go = (goal: string) => {
    const g = goal.trim()
    if (!g) return
    setDraft('')
    void start(g, runContext(person, candidate, url))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    go(draft)
  }

  const live = state.phase === 'run' && (state.run.status === 'running' || state.run.status === 'waiting')
  const chips = onProfile ? agentStarters(candidate, person) : AGENT_EXAMPLES

  return (
    <Card ref={ref} className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-virgilio-purple" />
          <Eyebrow>Let Gio work</Eyebrow>
        </div>
        {state.phase === 'run' && (
          <button
            type="button"
            className="text-[11px] text-virgilio-muted underline-offset-2 hover:underline disabled:opacity-50"
            onClick={() => void (live ? stop() : clear())}
          >
            {live ? 'Stop' : 'New goal'}
          </button>
        )}
      </div>

      {state.phase === 'idle' && (
        <>
          {!onProfile && (
            <div className="mt-1 font-poppins text-[15px] font-semibold tracking-[-0.01em]">
              Give Gio a goal<span className="text-lilac">.</span>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                disabled={!ready}
                className="gio-pressable rounded-full border border-virgilio-border bg-white px-2.5 py-1 text-left text-[12px] hover:bg-[#F4F3EF] disabled:opacity-50"
                onClick={() => go(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <form className="mt-3 flex items-start gap-2" onSubmit={submit}>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submit(e)
                }
              }}
              rows={2}
              disabled={!ready}
              placeholder={ready ? (onProfile ? 'Or tell Gio what to do with this person\u2026' : 'What should Gio do? Jobs, people, shortlists\u2026') : 'Reading the profile\u2026'}
              aria-label="Tell Gio what to do"
              className="min-h-[60px] min-w-0 flex-1 resize-none rounded-lg border border-virgilio-border bg-white px-3 py-2 text-[13px] leading-[20px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none disabled:bg-[#FAFAF8]"
            />
            <Button type="submit" className="h-9 w-9 shrink-0 px-0" aria-label="Start" disabled={!ready || !draft.trim()}>
              <ArrowUp className="h-4 w-4" />
            </Button>
          </form>
          <StatusLine>Gio works step by step and asks before spending credits or adding more than five people.</StatusLine>
        </>
      )}

      {state.phase === 'starting' && (
        <div className="mt-2" aria-busy="true">
          <GoalPill goal={state.goal} sweeping />
          <div className="mt-2 flex items-center gap-2 text-[12px] text-virgilio-muted">
            <span className="gio-spinner !h-3 !w-3 !border-[1.5px]" aria-hidden="true" />
            Gio is reading what it has…
          </div>
        </div>
      )}

      {state.phase === 'run' && (
        <div className="mt-2">
          <Run
            run={state.run}
            busy={state.busy}
            error={state.error}
            onAnswer={(yes, text) => void answer(yes, text)}
            onRetry={() => void resume()}
            onAgain={() => go(state.run.goal)}
          />
        </div>
      )}
    </Card>
  )
}
