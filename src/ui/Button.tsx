import { forwardRef, type ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'md' | 'icon'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  /** Keeps the width and swaps the label for a spinner. Never swap the label text. */
  loading?: boolean
  /** icon: a 32px square with its icon centred and no padding (Send, Stop, queue). */
  size?: Size
}

// The size lives here, not in a caller's className: the base padding and height
// would otherwise win in the stylesheet's order (no class merging in the panel).
const SIZE: Record<Size, string> = {
  md: 'h-9 px-3.5',
  icon: 'h-8 w-8 px-0',
}

const VARIANT: Record<Variant, string> = {
  primary: 'bg-noir text-white hover:bg-[#2a2a24] disabled:bg-[#9a9a94]',
  secondary: 'bg-white text-virgilio-text border border-virgilio-border hover:bg-[#F4F3EF]',
  ghost: 'bg-transparent text-virgilio-muted hover:bg-[#F1F0EC] hover:text-virgilio-text',
  danger: 'bg-[#C2372B] text-white hover:bg-[#A82E24] disabled:bg-[#D9A39E]',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`gio-pressable relative inline-flex ${SIZE[size]} items-center justify-center gap-2 whitespace-nowrap rounded-lg font-poppins text-[13px] font-semibold disabled:cursor-not-allowed ${VARIANT[variant]} ${className}`}
      {...rest}
    >
      <span className={loading ? 'invisible' : 'contents'}>{children}</span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="gio-spinner" />
        </span>
      )}
    </button>
  )
})
