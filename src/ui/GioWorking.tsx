// Gio working (Allan's gio-working.svg, 2026-12-19): the logomark leans, nods, hops and
// throws two purple sparks on a 3.6-second loop while Gio works. Drawn in currentColor, so it
// takes the text colour around it; the sparks stay #7454FF. Its shapes and keyframes are
// Allan's exactly (`.gio-work` in sidepanel/index.css); with reduced motion it rests still.

const VIEW_W = 38
const VIEW_H = 48

export function GioWorking({ height = 22, className }: { height?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-6 14 38 48"
      width={Math.round((height * VIEW_W) / VIEW_H * 10) / 10}
      height={height}
      role="img"
      aria-label="Gio is working"
      className={className ? `gio-work ${className}` : 'gio-work'}
      style={{ overflow: 'visible' }}
      data-gio-working
    >
      <ellipse className="gw gw-shadow" cx="12.5" cy="58.6" rx="8.5" ry="1.4" fill="currentColor" opacity=".14" />
      <g className="gw gw-body">
        <g className="gw gw-tail">
          <rect x="7.45" y="47.58" width="13.23" height="8.83" rx="4.41" fill="currentColor" />
        </g>
        <g className="gw gw-head">
          <circle cx="10.79" cy="37.19" r="9.9" fill="currentColor" />
        </g>
      </g>
      <path className="gw gw-spark" d="M24 20.6 L25.1 23.9 L28.4 25 L25.1 26.1 L24 29.4 L22.9 26.1 L19.6 25 L22.9 23.9 Z" fill="#7454FF" opacity="0" />
      <path className="gw gw-spark2" d="M28.5 29.2 L29.1 30.4 L30.3 31 L29.1 31.6 L28.5 32.8 L27.9 31.6 L26.7 31 L27.9 30.4 Z" fill="#7454FF" opacity="0" />
    </svg>
  )
}
