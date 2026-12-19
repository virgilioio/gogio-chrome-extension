import { useEffect, useRef, useState } from 'react'
import { History, Trash } from '@/ui/icons'
import { whenText, type ThreadSummary } from '@/lib/thread'

interface Props {
  recent: ThreadSummary[] | null
  error: string | null
  currentId: string | null
  onOpen: () => void
  onPick: (id: string) => void
  /** Deletes a conversation at once; the toast has Undo. */
  onRemove: (id: string) => void
}

/** The clock in the header: today's and the last week's conversations; a click reopens one. */
export function RecentMenu({ recent, error, currentId, onOpen, onPick, onRemove }: Props) {
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const close = () => {
    if (open) setLeaving(true)
  }
  useEffect(() => {
    if (!open) return
    onOpen()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const onLeaveEnd = () => {
    if (leaving) {
      setLeaving(false)
      setOpen(false)
    }
  }
  const today = new Date().toDateString()
  const groups: Array<[string, ThreadSummary[]]> = [
    ['Today', (recent ?? []).filter((t) => new Date(t.updated_at ?? t.created_at).toDateString() === today)],
    ['Last 7 days', (recent ?? []).filter((t) => new Date(t.updated_at ?? t.created_at).toDateString() !== today)],
  ]
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Recent conversations"
        title="Recent conversations"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="gio-pressable flex h-8 w-8 items-center justify-center rounded-full text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text"
      >
        <History className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Recent conversations"
          data-state={leaving ? 'closed' : 'open'}
          onAnimationEnd={onLeaveEnd}
          className="gio-pop absolute right-0 top-[calc(100%+6px)] z-50 max-h-[420px] w-[300px] overflow-y-auto rounded-2xl bg-white p-1.5"
          data-recent
        >
          {recent === null && !error && (
            <div className="space-y-1.5 p-1.5" aria-busy="true">
              <div className="gio-shimmer h-9 rounded-md" />
              <div className="gio-shimmer h-9 rounded-md" />
            </div>
          )}
          {error && <div className="px-2 py-2 text-[12px] text-danger">Couldn’t load your conversations.</div>}
          {recent && !recent.length && <div className="px-2 py-2 text-[12px] text-virgilio-muted">No conversations yet this week.</div>}
          {groups.map(([label, items]) =>
            items.length ? (
              <div key={label}>
                <p className="px-2 pb-0.5 pt-1.5 text-[11px] text-virgilio-muted">{label}</p>
                {items.map((t) => (
                  <div
                    key={t.id}
                    data-recent-row={t.id}
                    className={`group relative flex items-center rounded-md hover:bg-[#F1F0EC] ${t.id === currentId ? 'bg-[#F6F5F1]' : ''}`}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left"
                      onClick={() => {
                        close()
                        onPick(t.id)
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] leading-[18px]">{t.title}</span>
                        <span className="block text-[11px] leading-[14px] text-virgilio-muted">
                          {t.messages} message{t.messages === 1 ? '' : 's'}
                          {t.status === 'running' || t.status === 'waiting' ? ' · going' : ''}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-virgilio-muted group-hover:invisible group-focus-within:invisible">{whenText(t.updated_at ?? t.created_at)}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete conversation: ${t.title}`}
                      title="Delete conversation"
                      data-recent-remove
                      onClick={() => onRemove(t.id)}
                      className="gio-pressable absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-virgilio-muted opacity-0 hover:bg-white hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
                    >
                      <Trash className="h-[15px] w-[15px]" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  )
}
