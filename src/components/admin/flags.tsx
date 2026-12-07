import React, { useId } from 'react'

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

export function FlagCN({ className }: FlagProps): React.JSX.Element {
  return (
    <svg {...common} className={className}>
      <rect fill="#de2910" height="20" width="30" />
      <polygon fill="#ffde00" points="5,2.2 6.2,5.6 9.8,5.7 6.9,7.8 7.9,11.2 5,9.2 2.1,11.2 3.1,7.8 0.2,5.7 3.8,5.6" />
      <polygon fill="#ffde00" points="10,1 10.5,2.4 12,2.4 10.8,3.3 11.2,4.7 10,3.9 8.8,4.7 9.2,3.3 8,2.4 9.5,2.4" />
      <polygon fill="#ffde00" points="12,4 12.5,5.4 14,5.4 12.8,6.3 13.2,7.7 12,6.9 10.8,7.7 11.2,6.3 10,5.4 11.5,5.4" />
      <polygon fill="#ffde00" points="12,8 12.5,9.4 14,9.4 12.8,10.3 13.2,11.7 12,10.9 10.8,11.7 11.2,10.3 10,9.4 11.5,9.4" />
      <polygon fill="#ffde00" points="10,10.5 10.5,11.9 12,11.9 10.8,12.8 11.2,14.2 10,13.4 8.8,14.2 9.2,12.8 8,11.9 9.5,11.9" />
    </svg>
  )
}
