import type { HTMLAttributes } from 'react'

/** A white card on the cream page, as in the ATS. */
export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-virgilio-border bg-white shadow-card ${className}`} {...rest} />
}
