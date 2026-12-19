import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Check } from './icons'

// Gio ATS's toast in the panel (Allan, 2026-12-19): ink, opal text, a green tick,
// bottom-left, one at a time, 6 seconds, paused on hover and while the panel is hidden.
// Transitions, not keyframes, so a toast that replaces another never restarts from zero.

export interface ToastInput {
  text: string
  action?: { label: string; onClick: () => void }
}

interface ToastItem extends ToastInput {
  id: number
}

const DURATION_MS = 6000
const EXIT_MS = 200

let current: ToastItem | null = null
let counter = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Shows a toast in place of the one showing. */
export function showToast(t: ToastInput): void {
  counter += 1
  current = { ...t, id: counter }
  emit()
}

function clearToast(id: number): void {
  if (current?.id !== id) return
  current = null
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Mount once, inside a positioned box the toast sits at the bottom-left of. */
export function Toaster() {
  const item = useSyncExternalStore(subscribe, () => current)
  const [leaving, setLeaving] = useState(false)
  const [hover, setHover] = useState(false)
  const left = useRef(DURATION_MS)

  useEffect(() => {
    left.current = DURATION_MS
    setLeaving(false)
  }, [item?.id])

  useEffect(() => {
    if (!item || leaving || hover) return
    let started = Date.now()
    let timer: number | null = null
    const run = () => {
      started = Date.now()
      timer = window.setTimeout(() => setLeaving(true), left.current)
    }
    const pause = () => {
      if (timer != null) window.clearTimeout(timer)
      timer = null
      left.current = Math.max(0, left.current - (Date.now() - started))
    }
    const onVisibility = () => (document.hidden ? pause() : run())
    if (!document.hidden) run()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      pause()
    }
  }, [item, leaving, hover])

  useEffect(() => {
    if (!leaving || !item) return
    const t = window.setTimeout(() => clearToast(item.id), EXIT_MS)
    return () => window.clearTimeout(t)
  }, [leaving, item])

  if (!item) return null
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 flex" aria-live="polite">
      <div
        key={item.id}
        role="status"
        className="gio-toast pointer-events-auto flex min-w-0 max-w-full items-center gap-2.5"
        data-leaving={leaving ? '' : undefined}
        data-toast
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <Check className="h-4 w-4 shrink-0 text-[#12b886]" aria-hidden="true" />
        <span className="line-clamp-2 min-w-0 flex-1">{item.text}</span>
        {item.action && (
          <button
            type="button"
            className="gio-toast-button shrink-0"
            onClick={() => {
              item.action!.onClick()
              setLeaving(true)
            }}
          >
            {item.action.label}
          </button>
        )}
      </div>
    </div>
  )
}
