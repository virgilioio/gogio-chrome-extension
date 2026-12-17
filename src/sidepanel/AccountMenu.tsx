import { useEffect, useId, useRef, useState, type ComponentType, type SVGProps } from 'react'
import { CalendarClock, Check, Copy, ExternalLink, LifeBuoy, LinkIcon, LogOut, MoreHorizontal, UserIcon, Zap } from '@/ui/icons'
import { askWorker, type SignedIn } from '@/lib/messages'
import { ATS_URL } from '@/lib/config'

// The ATS's account menu (src/components/layout/AccountMenu.tsx there), behind a
// round "..." in the panel's header, as the ATS's own top bar does: you, the
// workspace and your role, the booking link with Copy, credits, quick access,
// help and Sign out last. Pages of the ATS open in a new tab: the panel can't
// show them itself.

type Icon = ComponentType<SVGProps<SVGSVGElement>>

interface Props {
  me: SignedIn
  onSignOut: () => void
}

function displayName(me: SignedIn) {
  return me.fullName?.trim() || me.email.split('@')[0] || 'You'
}

function initialsOf(me: SignedIn) {
  const name = me.fullName?.trim()
  if (name) {
    const parts = name.split(/\s+/)
    return parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 1).toUpperCase()
  }
  return (me.email[0] ?? '?').toUpperCase()
}

function openInGio(path: string) {
  void askWorker({ type: 'open', url: path })
}

function Row({ icon: Icon, label, meta, onClick, danger }: { icon: Icon; label: string; meta?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`group flex w-full items-center gap-2.5 rounded-[9px] px-2 py-1.5 text-left ${danger ? 'hover:bg-[#FEF2F2]' : 'hover:bg-[#F6F5F1]'}`}
    >
      <span
        className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg ${
          danger ? 'bg-[#FEE2E2] text-[#DC2626]' : 'bg-[#F1F0EC] text-[#5A6072] group-hover:bg-[#EDE4FF] group-hover:text-virgilio-purple'
        }`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] font-medium leading-tight ${danger ? 'text-[#DC2626]' : 'text-noir'}`}>{label}</span>
        {meta && <span className="mt-0.5 block truncate text-[11px] leading-tight text-[#8B8F9E]">{meta}</span>}
      </span>
    </button>
  )
}

export function AccountMenu({ me, onSignOut }: Props) {
  const [open, setOpen] = useState(false)
  // Closed state stays mounted for the leave animation, then unmounts.
  const [leaving, setLeaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [imageOk, setImageOk] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const close = () => {
    if (!open) return
    setLeaving(true)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
        triggerRef.current?.focus()
      }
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

  const copyBooking = async () => {
    if (!me.bookingUrl) return
    try {
      await navigator.clipboard.writeText(me.bookingUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      /* the clipboard refused; nothing to say */
    }
  }

  const name = displayName(me)
  const workspace = me.tenantName ?? 'Workspace'
  const bookingDisplay = me.bookingUrl?.replace(/^https?:\/\//, '') ?? null
  const showPhoto = !!me.avatarUrl && imageOk

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Account"
        title="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className="gio-pressable flex h-8 w-8 items-center justify-center rounded-full text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text"
      >
        <MoreHorizontal className="h-[18px] w-[18px]" />
      </button>

      {open && (
        <div
          id={panelId}
          role="menu"
          aria-label="Account"
          data-state={leaving ? 'closed' : 'open'}
          onAnimationEnd={onLeaveEnd}
          className="gio-pop absolute right-0 top-[calc(100%+6px)] z-50 w-[316px] overflow-hidden rounded-2xl bg-white"
        >
          {/* 1. You */}
          <div className="flex items-center gap-3 p-[14px]">
            <span className="relative shrink-0">
              <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-virgilio-purple font-poppins text-[13px] font-semibold text-white">
                {showPhoto ? (
                  <img src={me.avatarUrl ?? undefined} alt="" className="h-full w-full object-cover" onError={() => setImageOk(false)} />
                ) : (
                  initialsOf(me)
                )}
              </span>
              <span aria-hidden className="absolute bottom-0 right-0 h-[10px] w-[10px] rounded-full bg-[#12B886]" style={{ boxShadow: '0 0 0 2.5px #fff' }} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-poppins text-[14.5px] font-semibold leading-tight tracking-[-0.01em] text-noir">{name}</span>
              <span className="mt-0.5 block truncate text-[12px] leading-tight text-[#8B8F9E]">{me.email}</span>
            </span>
          </div>

          {/* 2. Workspace */}
          <div className="px-3 pb-3">
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[#ECEAE2] bg-[#F6F5F1]" style={{ padding: '9px 11px' }}>
              <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-lg bg-noir font-poppins text-[12px] font-semibold text-white">
                {workspace.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-poppins text-[12.5px] font-semibold leading-tight text-noir">{workspace}</span>
                <span className="mt-0.5 block text-[10.5px] leading-tight text-[#8B8F9E]">Workspace</span>
              </span>
              {me.role && (
                <span className="inline-flex h-[20px] shrink-0 items-center rounded-full bg-[#EDE4FF] px-2 font-poppins text-[10.5px] font-semibold text-[#5B21B6]">{me.role}</span>
              )}
            </div>
          </div>

          {/* 3. Booking link and credits */}
          {(bookingDisplay || me.creditsLeft !== null) && (
            <div className="flex flex-col gap-2 px-3 pb-3">
              {bookingDisplay && (
                <div className="flex items-center gap-2.5 rounded-[10px] border border-[#EDECE6] bg-[#FAFAF7]" style={{ padding: '10px 12px' }}>
                  <span className={`flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-lg ${copied ? 'bg-[#D1FAE5] text-[#0B7A57]' : 'bg-[#F1F0EC] text-[#5A6072]'}`}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <LinkIcon className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-poppins text-[12px] font-semibold leading-tight text-noir">Booking link</span>
                    <span
                      className={`mt-0.5 block truncate text-[10.5px] leading-tight ${copied ? 'font-medium text-[#0B7A57]' : 'text-[#8B8F9E]'}`}
                      style={copied ? undefined : { fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace" }}
                    >
                      {copied ? 'Copied to clipboard' : bookingDisplay}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyBooking()}
                    className={`gio-pressable inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full px-2.5 font-poppins text-[11px] font-semibold ${
                      copied ? 'bg-[#0B7A57] text-white' : 'bg-noir text-virgilio-cream hover:bg-[#1a1a15]'
                    }`}
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
              {me.creditsLeft !== null && (
                <div className="flex items-center gap-2.5 rounded-[10px] border border-[#EDE4FF]" style={{ background: 'linear-gradient(180deg,#FAF8FF,#fff)', padding: '10px 11px' }}>
                  <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-lg bg-[#EDE4FF] text-virgilio-purple">
                    <Zap className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-poppins text-[13.5px] font-semibold leading-tight text-noir tabular-nums">{me.creditsLeft.toLocaleString()} credits</span>
                    <span className="mt-0.5 block text-[10.5px] leading-tight text-[#8B8F9E]">AI sourcing &amp; enrichment</span>
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="h-px bg-[#F1F0EC]" />

          {/* 4. Quick access */}
          <div className="px-2 pb-2 pt-2.5">
            <p className="px-2 pb-1.5 font-poppins text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8B8F9E]">Quick access</p>
            <div className="flex flex-col gap-0.5">
              <Row icon={ExternalLink} label="Open Gio ATS" meta="Jobs, candidates and your queue" onClick={() => { close(); openInGio(ATS_URL) }} />
              <Row icon={UserIcon} label="My profile" meta="Role, work, earnings & agreements" onClick={() => { close(); openInGio('/me') }} />
              <Row icon={CalendarClock} label="My availability" meta="Interview scheduling hours" onClick={() => { close(); openInGio('/settings?tab=booking') }} />
            </div>
          </div>

          <div className="h-px bg-[#F1F0EC]" />

          {/* 5. Help and Sign out */}
          <div className="flex flex-col gap-0.5 px-2 py-2">
            <Row icon={LifeBuoy} label="Help & support" onClick={() => { close(); window.open('mailto:support@virgilio.tech', '_blank', 'noopener') }} />
            <Row icon={LogOut} label="Sign out" danger onClick={() => { close(); onSignOut() }} />
          </div>
        </div>
      )}
    </div>
  )
}
