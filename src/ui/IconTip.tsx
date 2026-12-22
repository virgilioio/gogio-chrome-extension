import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// Gio ATS's IconTip in the panel (CLAUDE.md §2): the name of an icon-only control,
// shown after 400ms of a mouse resting on it or when it takes keyboard focus. A
// neighbour opened within 400ms of the last one closing appears at once, with no
// animation. Never on touch. Drawn above the control, kept inside the panel.

const DELAY = 400
const SKIP = 400
const EXIT = 125
let lastClosed = 0

type Phase = 'delayed-open' | 'instant-open' | 'closed'

export function IconTip({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const shown = useRef(false)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  const clear = () => window.clearTimeout(timer.current)

  const open = useCallback(() => {
    clear()
    if (Date.now() - lastClosed < SKIP) { shown.current = true; setPhase('instant-open') }
    else timer.current = window.setTimeout(() => { shown.current = true; setPhase('delayed-open') }, DELAY)
  }, [])

  // The close time is noted at once (not inside a state update React runs later),
  // so the neighbour entered in the same pointer move already sees it.
  const close = useCallback(() => {
    clear()
    if (!shown.current) return
    shown.current = false
    lastClosed = Date.now()
    setPhase('closed')
    timer.current = window.setTimeout(() => { setPhase(null); setPos(null) }, EXIT)
  }, [])

  useEffect(() => () => clear(), [])

  // Above the control, centred on it, kept 8px inside the panel's edges.
  useLayoutEffect(() => {
    if (!phase || phase === 'closed' || !anchor.current || !tip.current) return
    const a = anchor.current.getBoundingClientRect()
    // offsetWidth, not the drawn box: while it grows in, the drawn box is scaled down.
    const w = tip.current.offsetWidth
    const h = tip.current.offsetHeight
    const left = Math.min(Math.max(8, a.left + a.width / 2 - w / 2), window.innerWidth - 8 - w)
    setPos({ left, top: a.top - h - 6 })
  }, [phase])

  return (
    <span
      ref={anchor}
      className={`inline-flex shrink-0 ${className}`}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') open() }}
      onPointerLeave={close}
      onPointerDown={close}
      onFocus={(e) => { if (e.target.matches(':focus-visible')) open() }}
      onBlur={close}
      onKeyDown={(e) => { if (e.key === 'Escape') close() }}
    >
      {children}
      {phase &&
        createPortal(
          <div
            ref={tip}
            role="tooltip"
            aria-hidden="true"
            data-state={phase}
            data-icon-tip
            className="gio-tip pointer-events-none fixed z-[90] whitespace-nowrap rounded-md border border-virgilio-border bg-white px-2.5 py-1 text-[12px] font-medium leading-[18px] text-virgilio-text"
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
          >
            {label}
          </div>,
          document.body,
        )}
    </span>
  )
}
