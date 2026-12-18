import { forwardRef, type HTMLAttributes } from 'react'

/** A white card on the cream page, as in the ATS. */
export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Card({ className = '', ...rest }, ref) {
  return <div ref={ref} className={`rounded-xl border border-virgilio-border bg-white shadow-card ${className}`} {...rest} />
})
