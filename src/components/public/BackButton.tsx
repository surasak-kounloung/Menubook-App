'use client'

import React from 'react'

/** Goes to the page before this one, or to `homeHref` when there is none: a link opened in a new tab has no history. */
export function BackButton({ homeHref, className, children }: { homeHref: string; className: string; children: React.ReactNode }): React.JSX.Element {
  const goBack = () => (history.length > 1 ? history.back() : location.assign(homeHref))

  return (
    <button type="button" className={className} onClick={goBack}>
      {children}
    </button>
  )
}
