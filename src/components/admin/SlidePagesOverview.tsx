import type { Payload } from 'payload'
import React from 'react'

import { loadSlidePagesOverview } from '@/lib/admin/slidePagesOverview'
import type { User } from '@/payload-types'

type Props = { payload: Payload; user?: User | null }

/** Dashboard block above Payload's collection cards: every slide page with its cover and slide count per language. */
export async function SlidePagesOverview({ payload, user }: Props): Promise<React.JSX.Element | null> {
  if (!user) return null
  const pages = await loadSlidePagesOverview(payload, user)

  return (
    <section className="slide-overview">
      <p className="slide-overview__greeting">สวัสดี คุณ{user.name}</p>
      <h2 className="slide-overview__heading">หน้าสไลด์</h2>
      <div className="slide-overview__grid">
        {pages.map((page) => (
          <a className="slide-overview__card" href={page.href} key={page.id}>
            {page.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- an admin thumbnail served from /media
              <img alt="" className="slide-overview__cover" src={page.coverUrl} />
            ) : (
              <span className="slide-overview__cover slide-overview__cover--empty">ยังไม่มีรูป</span>
            )}
            <span className="slide-overview__title">{page.title}</span>
            <span className="slide-overview__chips">
              {page.counts.map((item) => (
                <span className="slide-overview__chip" key={item.code}>
                  {item.label} {item.count}
                </span>
              ))}
            </span>
            <span className="slide-overview__updated">
              แก้ล่าสุด {new Date(page.updatedAt).toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' })}
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}
