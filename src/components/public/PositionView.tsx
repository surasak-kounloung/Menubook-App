'use client'

import React from 'react'

import type { PositionPageView } from '@/public/types'

/** The legacy position page: a back button and the picture of the treatment area. A client component for the button's history.back(). */
export function PositionView({ view }: { view: PositionPageView }): React.JSX.Element {
  return (
    <main className="main">
      <section className="section-position">
        <div className="position-wrapper">
          <div className="position-back">
            <button className="position-back-btn" onClick={() => history.back()}>
              {view.ui.backLabel}
            </button>
          </div>
          <div className="position-img">{view.image ? <img src={view.image.url} alt="" /> : null}</div>
        </div>
      </section>
    </main>
  )
}
