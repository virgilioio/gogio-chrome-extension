import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/ui/Button'
import { ArrowUp, Briefcase, FileText, ListPlus, MessageSquarePlus, Plus, Search, Square } from '@/ui/icons'
import { IconTip } from '@/ui/IconTip'
import type { JobOption } from '@/lib/api'
import { COMPOSE_EVENT, filterJobs, filterSearches, insertTag, searchLine, searchTag, sendText, tagQuery, tagSegments, tagsInText, type SearchOption, type TurnJob } from '@/lib/thread'
import { useJobs } from '../profile/AddToJob'
import { useSearches } from './useSearches'

/** A row of the "@" picker: an open job, or a Find search to go on with. */
type PickOption = { kind: 'job'; job: JobOption } | { kind: 'search'; search: SearchOption }

const MAX_ROWS = 6
const LINE = 22

interface Props {
  working: boolean
  disabled?: boolean
  placeholder: string
  suggestions: string[]
  onSend: (text: string, jobs: TurnJob[]) => void
  onStop: () => void
  onNewThread: () => void
  /** Attach the résumé on this page: only on a profile with someone in Gio. */
  onAttachResume: (() => void) | null
}

/**
 * The box at the bottom: grows to six lines, Enter sends, Shift+Enter a new
 * line; "@" opens the job picker over the caret and the chosen job becomes a
 * tag; "+" has Attach the résumé on this page and New conversation; Send turns
 * into Stop while Gio works.
 */
export function Composer({ working, disabled, placeholder, suggestions, onSend, onStop, onNewThread, onAttachResume }: Props) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<TurnJob[]>([])
  const [caret, setCaret] = useState(0)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [plusOpen, setPlusOpen] = useState(false)
  const [plusLeaving, setPlusLeaving] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const plusRef = useRef<HTMLDivElement>(null)
  const { jobs, error: jobsError } = useJobs()
  const { searches, error: searchesError } = useSearches(pickerOpen)
  const listId = useId()

  // Grow to the content, up to six lines, then scroll. The mirror behind the
  // box (it draws the text, with tags in blue) takes the same height.
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = 'auto'
    const max = LINE * MAX_ROWS + 16
    const height = `${Math.min(el.scrollHeight, max)}px`
    const overflow = el.scrollHeight > max ? 'auto' : 'hidden'
    el.style.height = height
    el.style.overflowY = overflow
    const m = mirrorRef.current
    if (m) {
      m.style.height = height
      m.style.overflowY = overflow
      m.scrollTop = el.scrollTop
    }
  }, [text])
  const syncScroll = () => {
    if (mirrorRef.current && areaRef.current) mirrorRef.current.scrollTop = areaRef.current.scrollTop
  }
  const segments = useMemo(() => tagSegments(text, tags), [text, tags])

  const query = pickerOpen ? tagQuery(text, caret) : null
  const jobOptions: JobOption[] = useMemo(() => (query ? filterJobs(jobs ?? [], query.query, 6) : []), [jobs, query])
  const searchOptions: SearchOption[] = useMemo(() => (query ? filterSearches(searches ?? [], query.query) : []), [searches, query])
  const options: PickOption[] = useMemo(
    () => [...jobOptions.map((job) => ({ kind: 'job' as const, job })), ...searchOptions.map((search) => ({ kind: 'search' as const, search }))],
    [jobOptions, searchOptions],
  )
  useEffect(() => {
    if (highlight >= options.length) setHighlight(0)
  }, [options.length, highlight])
  // Arrow keys keep the highlighted row in view (jobs and searches can pass the box's height).
  useEffect(() => {
    if (!pickerOpen) return
    const row = document.getElementById(listId)?.querySelector<HTMLElement>('[aria-selected="true"]')
    row?.scrollIntoView({ block: 'nearest' })
  }, [highlight, pickerOpen, listId])

  const pick = (option: PickOption) => {
    if (!query) return
    const tag: TurnJob = option.kind === 'job' ? { id: option.job.id, title: option.job.title, job_code: option.job.job_code } : searchTag(option.search)
    const next = insertTag(text, query.start, caret, tag)
    setText(next.text)
    setTags((t) => (t.some((x) => x.id === tag.id) ? t : [...t, tag]))
    setPickerOpen(false)
    requestAnimationFrame(() => {
      const el = areaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(next.caret, next.caret)
      setCaret(next.caret)
    })
  }

  const send = () => {
    const body = sendText(text)
    // While Gio works the message is queued for its next step (1.4.1).
    if (!body || disabled) return
    onSend(body, tagsInText(body, tags))
    setText('')
    setTags([])
    setPickerOpen(false)
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (pickerOpen && query) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlight((h) => (options.length ? (h + 1) % options.length : 0))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlight((h) => (options.length ? (h - 1 + options.length) % options.length : 0))
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && options[highlight]) {
        e.preventDefault()
        pick(options[highlight])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setPickerOpen(false)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  // The choice card's "Another job...": start writing with "@" and the job picker open.
  useEffect(() => {
    const onCompose = (e: Event) => {
      const detail = (e as CustomEvent<{ text?: string; jobs?: TurnJob[]; replace?: boolean }>).detail
      const start = detail?.text ?? ''
      const el = areaRef.current
      // Edit on a queued message puts it back in the box with its tags (replace); "@" adds to what's there.
      const value = detail?.replace ? start : text && !text.endsWith(' ') ? `${text} ${start}` : `${text}${start}`
      if (detail?.replace) setTags(detail.jobs ?? [])
      onChange(value, value.length)
      requestAnimationFrame(() => {
        el?.focus()
        el?.setSelectionRange(value.length, value.length)
      })
    }
    window.addEventListener(COMPOSE_EVENT, onCompose)
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose)
  })

  const onChange = (value: string, pos: number) => {
    setText(value)
    setCaret(pos)
    const q = tagQuery(value, pos)
    const typedAt = value[pos - 1] === '@' && q
    if (typedAt) {
      setPickerOpen(true)
      setHighlight(0)
    } else if (!q) setPickerOpen(false)
  }

  // The "+" menu: Esc and a click outside close it.
  useEffect(() => {
    if (!plusOpen) return
    const close = () => setPlusLeaving(true)
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: MouseEvent) => {
      if (plusRef.current && !plusRef.current.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('mousedown', onDown)
    }
  }, [plusOpen])
  const closePlus = () => setPlusLeaving(true)
  const onPlusLeaveEnd = () => {
    if (plusLeaving) {
      setPlusLeaving(false)
      setPlusOpen(false)
    }
  }

  const empty = !text.trim()

  /** A suggestion chip fills the box; the caret lands after its "@" so the picker opens. */
  const fill = (s: string) => {
    const at = s.indexOf('@')
    const pos = at >= 0 ? at + 1 : s.length
    setText(s)
    requestAnimationFrame(() => {
      const el = areaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(pos, pos)
      setCaret(pos)
      setPickerOpen(at >= 0)
      setHighlight(0)
    })
  }

  const renderOption = (o: PickOption, i: number) => {
    const title = o.kind === 'job' ? o.job.title : o.search.name
    const line = o.kind === 'job' ? [o.job.client, o.job.job_code].filter(Boolean).join(' · ') : searchLine(o.search)
    const Icon = o.kind === 'job' ? Briefcase : Search
    return (
      <button
        key={`${o.kind}:${o.kind === 'job' ? o.job.id : o.search.id}`}
        type="button"
        role="option"
        aria-selected={i === highlight}
        data-pick={o.kind}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left ${i === highlight ? 'bg-[#F1F0EC]' : ''}`}
        onMouseEnter={() => setHighlight(i)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pick(o)}
      >
        <Icon className="h-4 w-4 shrink-0 text-virgilio-muted" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-[18px]">{title}</span>
          <span className="block truncate text-[11px] leading-[14px] text-virgilio-muted">{line}</span>
        </span>
      </button>
    )
  }

  return (
    <div className="border-t border-virgilio-border bg-virgilio-cream px-3 pb-3 pt-2" data-composer>
      {suggestions.length > 0 && empty && !working && (
        <div className="mb-2 flex flex-wrap gap-1.5" data-suggestions>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={disabled}
              className="gio-pressable rounded-full border border-virgilio-border bg-white px-3 py-1.5 text-left text-[13px] hover:bg-[#F4F3EF] disabled:opacity-50"
              onClick={() => fill(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        {pickerOpen && query && (
          <div
            id={listId}
            role="listbox"
            aria-label="Tag a job or a search"
            className="gio-pop absolute bottom-[calc(100%+6px)] left-0 z-40 max-h-[232px] w-full overflow-y-auto rounded-xl bg-white p-1 [--pop-origin:bottom_left]"
            data-job-picker
          >
            {jobs === null && !jobsError && (
              <div className="space-y-1 p-1" aria-busy="true">
                <div className="gio-shimmer h-9 rounded-md" />
                <div className="gio-shimmer h-9 rounded-md" />
              </div>
            )}
            {jobs !== null && (
              <p className="px-2 pb-0.5 pt-1 text-[12px] leading-[20px] text-virgilio-muted" role="presentation">Jobs</p>
            )}
            {jobsError && <div className="px-2 py-1.5 text-[12px] text-danger">Couldn’t load your jobs.</div>}
            {jobs && !jobOptions.length && <div className="px-2 py-1 text-[12px] text-virgilio-muted">{query.query ? 'No open job matches.' : 'No open jobs.'}</div>}
            {jobOptions.map((j, i) => renderOption({ kind: 'job', job: j }, i))}
            {(searches !== null || searchesError) && (
              <>
                <div className="mx-2 my-1 h-px bg-virgilio-border" role="presentation" />
                <p className="px-2 pb-0.5 text-[12px] leading-[20px] text-virgilio-muted" role="presentation">Searches</p>
              </>
            )}
            {searchesError && <div className="px-2 py-1.5 text-[12px] text-danger">Couldn’t load your searches.</div>}
            {searches && !searchOptions.length && (
              <div className="px-2 py-1 text-[12px] text-virgilio-muted">{query.query ? 'No search matches.' : 'No Find searches yet.'}</div>
            )}
            {searchOptions.map((sr, i) => renderOption({ kind: 'search', search: sr }, jobOptions.length + i))}
          </div>
        )}

        <div className={`flex items-end gap-1.5 rounded-2xl border bg-white p-1.5 ${disabled ? 'border-virgilio-border' : 'border-virgilio-border focus-within:border-[var(--input-border-focus)] focus-within:shadow-[var(--input-ring)]'}`}>
          <div ref={plusRef} className="relative">
            <button
              type="button"
              aria-label="More"
              aria-haspopup="menu"
              aria-expanded={plusOpen}
              disabled={disabled}
              className="gio-pressable flex h-8 w-8 items-center justify-center rounded-full text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text disabled:opacity-50"
              onClick={() => (plusOpen ? closePlus() : setPlusOpen(true))}
            >
              <Plus className="h-4 w-4" />
            </button>
            {plusOpen && (
              <div
                role="menu"
                aria-label="More"
                data-state={plusLeaving ? 'closed' : 'open'}
                onAnimationEnd={onPlusLeaveEnd}
                className="gio-pop absolute bottom-[calc(100%+6px)] left-0 z-50 w-[240px] rounded-xl bg-white p-1 [--pop-origin:bottom_left]"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!onAttachResume}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-[#F1F0EC] disabled:text-virgilio-muted disabled:hover:bg-transparent"
                  onClick={() => {
                    closePlus()
                    onAttachResume?.()
                  }}
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">Attach the résumé on this page</span>
                    {!onAttachResume && <span className="block text-[11px] leading-[14px] text-virgilio-muted">Open a profile of someone in Gio</span>}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-[#F1F0EC]"
                  onClick={() => {
                    closePlus()
                    onNewThread()
                  }}
                >
                  <MessageSquarePlus className="h-4 w-4 shrink-0" />
                  <span className="truncate">New conversation</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative min-w-0 flex-1">
            {/* The text as drawn: the textarea above it is transparent and keeps the caret, selection and typing. */}
            <div
              ref={mirrorRef}
              aria-hidden="true"
              data-mirror
              className={`pointer-events-none absolute inset-x-0 top-0 min-h-[34px] whitespace-pre-wrap break-words px-1.5 py-[6px] text-[15px] leading-[22px] ${disabled ? 'text-virgilio-muted' : 'text-virgilio-text'}`}
            >
              {segments.map((seg, i) =>
                seg.tag ? (
                  <span key={i} className="text-virgilio-blue" data-tag>
                    {seg.text}
                  </span>
                ) : (
                  <span key={i}>{seg.text}</span>
                ),
              )}
              {'\u200b'}
            </div>
            <textarea
              ref={areaRef}
              value={text}
              rows={1}
              disabled={disabled}
              placeholder={placeholder}
              aria-label="Message Gio"
              aria-controls={pickerOpen ? listId : undefined}
              aria-expanded={pickerOpen || undefined}
              onChange={(e) => onChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
              onKeyUp={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onClick={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onKeyDown={onKey}
              onScroll={syncScroll}
              className="relative block min-h-[34px] w-full resize-none bg-transparent px-1.5 py-[6px] text-[15px] leading-[22px] text-transparent caret-virgilio-text placeholder:text-[#8A8F9E] focus:outline-none"
            />
          </div>

          {working && !empty && (
            <IconTip label="Queue for Gio's next step">
              <Button variant="secondary" size="icon" aria-label="Queue for Gio's next step" onClick={send} data-queue>
                <ListPlus className="h-4 w-4 shrink-0" />
              </Button>
            </IconTip>
          )}
          {working ? (
            <IconTip label="Stop">
              <Button size="icon" aria-label="Stop" onClick={onStop} data-stop>
                <Square className="h-3 w-3 shrink-0 fill-current" />
              </Button>
            </IconTip>
          ) : (
            <IconTip label="Send">
              <Button size="icon" aria-label="Send" disabled={disabled || empty} onClick={send} data-send>
                <ArrowUp className="h-4 w-4 shrink-0" />
              </Button>
            </IconTip>
          )}
        </div>
      </div>
    </div>
  )
}
