import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'

const FIELD =
  'h-9 w-full rounded-lg border border-virgilio-border bg-white px-3 text-[13px] text-virgilio-text placeholder:text-[#8A8F9E] focus:border-[var(--input-border-focus)] focus:shadow-[var(--input-ring)] focus:outline-none'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className = '', ...rest }, ref) {
  return <input ref={ref} className={`${FIELD} ${className}`} {...rest} />
})

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${FIELD} appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%235A6072' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")] bg-[length:12px_12px] bg-[right_10px_center] bg-no-repeat pr-8 ${className}`} {...rest}>
      {children}
    </select>
  )
}

export function Label({ children, htmlFor }: { children: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[12px] font-medium text-virgilio-muted">
      {children}
    </label>
  )
}

/** A reserved status line (18px) so messages never move the layout. */
export function StatusLine({ children, tone = 'muted' }: { children?: string | null; tone?: 'muted' | 'danger' | 'ok' }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'ok' ? 'text-[#1F7A4D]' : 'text-virgilio-muted'
  return (
    <p className={`min-h-[18px] text-[12px] leading-[18px] ${color}`} role="status" aria-live="polite">
      {children ?? ''}
    </p>
  )
}

export function Eyebrow({ children }: { children: string }) {
  return <div className="font-poppins text-[10.5px] font-semibold uppercase tracking-[0.06em] text-virgilio-muted">{children}</div>
}
