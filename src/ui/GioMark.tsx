import { useEffect, useState } from 'react'
import { GioGlyph } from './GioGlyph'
import { GioWorking } from './GioWorking'

/** How long the working Gio takes to fade back into the still glyph. */
const FADE_MS = 150

/**
 * The mark beside Gio's turn (1.3.6): the working Gio while it works, the still glyph
 * otherwise. Done, Stop, a failure or a question fade it back over 150ms; the working one
 * stays mounted only for that fade.
 */
export function GioMark({ working }: { working: boolean }) {
  const [shown, setShown] = useState(working)
  useEffect(() => {
    if (working) {
      setShown(true)
      return
    }
    const t = setTimeout(() => setShown(false), FADE_MS)
    return () => clearTimeout(t)
  }, [working])
  return (
    <span className="gio-mark relative mt-[3px] flex h-[22px] w-5 shrink-0 items-center justify-center" data-gio-mark={working ? 'working' : 'still'}>
      <span className="gio-mark-layer flex items-center justify-center" style={{ opacity: working ? 0 : 1 }}>
        <GioGlyph size={14} />
      </span>
      {shown && (
        <span className="gio-mark-layer absolute inset-0 flex -translate-y-[2px] items-center justify-center text-[#0d0d09]" style={{ opacity: working ? 1 : 0 }}>
          <GioWorking height={22} />
        </span>
      )}
    </span>
  )
}
