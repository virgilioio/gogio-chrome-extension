// Gio idling (Allan's gio-idle.svg, 2026-12-19): the logomark's dot and pill hop, settle and
// wag on a 5-second loop. Drawn in currentColor, so it takes the text colour around it. Its
// shapes and keyframes are Allan's exactly (`.gio-idle` in sidepanel/index.css); with reduced
// motion it rests still.

const VIEW_W = 34
const VIEW_H = 45

export function GioIdle({ height = 44, className }: { height?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-4.5 17 34 45"
      width={Math.round((height * VIEW_W) / VIEW_H)}
      height={height}
      role="img"
      aria-label="Gio"
      className={className ? `gio-idle ${className}` : 'gio-idle'}
      style={{ overflow: 'visible' }}
      data-gio-idle
    >
      <ellipse className="gi gi-shadow" cx="12.5" cy="58.6" rx="8.5" ry="1.4" fill="currentColor" opacity=".14" />
      <g className="gi gi-body">
        <g className="gi gi-tail">
          <rect x="7.45" y="47.58" width="13.23" height="8.83" rx="4.41" fill="currentColor" />
        </g>
        <g className="gi gi-head">
          <circle cx="10.79" cy="37.19" r="9.9" fill="currentColor" />
        </g>
      </g>
    </svg>
  )
}
