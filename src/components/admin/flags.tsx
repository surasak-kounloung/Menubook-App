import React, { useId } from 'react'

import { starPoints } from '@/lib/admin/star'

type FlagProps = { className?: string }

const common = { 'aria-hidden': true, focusable: false, height: 20, viewBox: '0 0 30 20', width: 30 } as const

export function FlagTH({ className }: FlagProps): React.JSX.Element {
  return (
    <svg {...common} className={className}>
      <rect fill="#a51931" height="20" width="30" />
      <rect fill="#f4f5f8" height="12" width="30" y="4" />
      <rect fill="#2d2a4a" height="6" width="30" y="7" />
    </svg>
  )
}

export function FlagGB({ className }: FlagProps): React.JSX.Element {
  const id = useId()
  const frame = `${id}-frame`
  const corners = `${id}-corners`
  return (
    <svg {...common} className={className}>
      <clipPath id={frame}>
        <rect height="20" width="30" />
      </clipPath>
      <clipPath id={corners}>
        <path d="M15 10h15v10zv10h-15zh-15v-10zv-10h15z" />
      </clipPath>
      <g clipPath={`url(#${frame})`}>
        <rect fill="#012169" height="20" width="30" />
        <path d="M0 0l30 20M30 0L0 20" stroke="#fff" strokeWidth="4" />
        <path clipPath={`url(#${corners})`} d="M0 0l30 20M30 0L0 20" stroke="#c8102e" strokeWidth="2.6" />
        <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6.6" />
        <path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="4" />
      </g>
    </svg>
  )
}

// The official construction on the flag's 30x20 grid: the large star (radius 3) at (5, 5) points up; each small star
// (radius 1) points at the large star's centre.
const CN_STARS = [
  starPoints(5, 5, 3, -Math.PI / 2),
  ...[
    [10, 2],
    [12, 4],
    [12, 7],
    [10, 9],
  ].map(([x, y]) => starPoints(x, y, 1, Math.atan2(5 - y, 5 - x))),
]

export function FlagCN({ className }: FlagProps): React.JSX.Element {
  return (
    <svg {...common} className={className}>
      <rect fill="#de2910" height="20" width="30" />
      {CN_STARS.map((points) => (
        <polygon fill="#ffde00" key={points} points={points} />
      ))}
    </svg>
  )
}
