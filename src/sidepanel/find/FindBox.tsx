import { useState, type FormEvent } from 'react'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Eyebrow, StatusLine } from '@/ui/Field'
import { ArrowUp, Search } from '@/ui/icons'
import { FIND_EXAMPLES } from '@/lib/find'
import { useFindSearch } from './useFindSearch'

/** "Describe who you're looking for": the panel's Find, off a profile. */
export function FindBox({ hint }: { hint: string }) {
  const { state, start } = useFindSearch()
  const [draft, setDraft] = useState('')
  const busy = state.phase === 'creating' || state.phase === 'running'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const prompt = draft.trim()
    if (!prompt || busy) return
    setDraft('')
    void start({ mode: 'prompt', prompt })
  }

  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5">
        <Search className="h-3.5 w-3.5 text-virgilio-muted" />
        <Eyebrow>Find</Eyebrow>
      </div>
      <div className="mt-1 font-poppins text-[15px] font-semibold tracking-[-0.01em]">
        Describe who you're looking for<span className="text-lilac">.</span>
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
          placeholder="Title, place, skills, anything that matters"
          aria-label="Describe who you're looking for"
          className="min-h-[60px] min-w-0 flex-1 resize-none rounded-lg border border-virgilio-border bg-white px-3 py-2 text-[13px] leading-[20px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none"
        />
        <Button type="submit" className="h-9 w-9 shrink-0 px-0" aria-label="Search" disabled={!draft.trim() || busy}>
          <ArrowUp className="h-4 w-4" />
        </Button>
      </form>
      {state.phase === 'idle' && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {FIND_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="gio-pressable rounded-full border border-virgilio-border bg-white px-2.5 py-1 text-left text-[12px] text-virgilio-muted hover:bg-[#F4F3EF] hover:text-virgilio-text"
              onClick={() => void start({ mode: 'prompt', prompt: ex })}
            >
              {ex}
            </button>
          ))}
        </div>
      )}
      <StatusLine>{state.phase === 'idle' ? hint : null}</StatusLine>
    </Card>
  )
}
