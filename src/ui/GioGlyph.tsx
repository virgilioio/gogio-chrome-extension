import type { SVGProps } from 'react'

/** The Gio Glyph: the dot and pill of the logomark (the ATS's `GioGlyph`). */
export function GioGlyph({ size = 24, style, ...rest }: Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> & { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 27 20.4 29.7"
      width={(size * 20.4) / 29.7}
      height={size}
      style={{ color: '#0d0d09', ...style }}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <circle cx="10.195" cy="37.191" r="9.895" />
      <rect x="6.863" y="47.578" width="13.231" height="8.832" rx="4.416" />
    </svg>
  )
}
