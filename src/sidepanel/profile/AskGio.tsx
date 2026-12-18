import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Eyebrow, StatusLine } from '@/ui/Field'
import { Markdown } from '@/ui/Markdown'
import { ArrowUp, Check, Copy, Sparkles } from '@/ui/icons'
import { askWorker } from '@/lib/messages'
import { askPresets, readLine, type AskResponse, type AskTurn } from '@/lib/ask'
import { markdownToText } from '@/lib/markdown'
import type { CandidateView, LinkedinPerson } from '@/lib/api'

interface Exchange {
  id: number
  question: string
  answer: string | null
  read: AskResponse['read'] | null
  /** The question is on its way, or it failed: Retry asks it again. */
  state: 'asking' | 'answered' | 'failed'
}

// The conversation lives as long as the panel does, one per profile; another
// profile has its own, and closing the panel clears them all.
const threads = new Map<string, Exchange[]>()
let nextId = 1

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      className="gio-pressable inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text"
      aria-label={done ? 'Copied' : 'Copy the answer'}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setDone(true))
      }}
    >
      {done ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

interface Props {
  profileKey: string
  person: LinkedinPerson | null
  candidate: CandidateView | null
}

export function AskGio({ profileKey, person, candidate }: Props) {
  const [, bump] = useState(0)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const thread = threads.get(profileKey) ?? []
  const busy = thread.some((x) => x.state === 'asking')

  useEffect(() => setDraft(''), [profileKey])
  useEffect(() => {
    if (thread.length) endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [thread.length, busy])

  const ask = async (question: string, retryId?: number) => {
    const q = question.trim()
    if (!q || busy) return
    const key = profileKey
    const list = threads.get(key) ?? []
    const history: AskTurn[] = list
      .filter((x) => x.state === 'answered' && x.answer && x.id !== retryId)
      .flatMap((x) => [
        { role: 'user' as const, content: x.question },
        { role: 'assistant' as const, content: x.answer! },
      ])
    let item = retryId != null ? list.find((x) => x.id === retryId) : undefined
    if (item) {
      item.state = 'asking'
      item.answer = null
    } else {
      item = { id: nextId++, question: q, answer: null, read: null, state: 'asking' }
      list.push(item)
    }
    threads.set(key, list)
    setDraft('')
    bump((n) => n + 1)

    const res = await askWorker<AskResponse>({
      type: 'api',
      action: 'ask',
      body: { question: q, history, person: person ?? undefined, candidate_id: candidate?.id ?? undefined },
    })
    if (!res.ok) {
      item.state = 'failed'
    } else {
      item.state = 'answered'
      item.answer = res.data.answer
      item.read = res.data.read
    }
    bump((n) => n + 1)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(draft)
  }

  const presets = askPresets(candidate, person)
  const ready = !!person || !!candidate

  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-virgilio-purple" />
        <Eyebrow>Ask Gio</Eyebrow>
      </div>

      {thread.length > 0 && (
        <ol className="mt-3 space-y-3" aria-live="polite">
          {thread.map((x) => (
            <li key={x.id} className="gio-arrive">
              <div className="ml-6 rounded-xl rounded-tr-sm bg-[#F1F0EC] px-3 py-2 text-[13px] leading-[20px]">{x.question}</div>
              <div className="mt-2 flex gap-2">
                <span className="mt-1 h-4 w-4 shrink-0 rounded-full bg-noir" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  {x.state === 'asking' ? (
                    <div className="space-y-2 py-1" aria-busy="true">
                      <div className="gio-shimmer h-[14px] w-full rounded" />
                      <div className="gio-shimmer h-[14px] w-5/6 rounded" />
                      <div className="gio-shimmer h-[14px] w-2/3 rounded" />
                    </div>
                  ) : x.state === 'failed' ? (
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="text-danger">Couldn't get an answer</span>
                      <span className="text-virgilio-muted">·</span>
                      <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => void ask(x.question, x.id)}>
                        Retry
                      </button>
                    </div>
                  ) : (
                    <>
                      <Markdown source={x.answer ?? ''} />
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] text-virgilio-muted">{x.read ? readLine(x.read) : ''}</span>
                        <CopyButton text={markdownToText(x.answer ?? '')} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
          <div ref={endRef} />
        </ol>
      )}

      {thread.length === 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              disabled={!ready || busy}
              className="gio-pressable rounded-full border border-virgilio-border bg-white px-2.5 py-1 text-left text-[12px] hover:bg-[#F4F3EF] disabled:opacity-50"
              onClick={() => void ask(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <form className="mt-3 flex items-center gap-2" onSubmit={submit}>
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={!ready}
          placeholder={ready ? (thread.length ? 'Ask a follow-up…' : 'Ask about this person…') : 'Reading the profile…'}
          aria-label="Ask Gio about this person"
          className="h-9 min-w-0 flex-1 rounded-lg border border-virgilio-border bg-white px-3 text-[13px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none disabled:bg-[#FAFAF8]"
        />
        <Button type="submit" className="h-9 w-9 shrink-0 px-0" aria-label="Ask" disabled={!ready || !draft.trim()} loading={busy}>
          <ArrowUp className="h-4 w-4" />
        </Button>
      </form>
      <StatusLine>{thread.length === 0 && ready ? (candidate ? 'Gio answers from the profile and their Gio Fit.' : 'Gio reads the public profile and your open jobs.') : null}</StatusLine>
    </Card>
  )
}
