import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter, SetStepNav } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { ADMIN_ROUTE } from '@/lib/adminRoute'
import { loadReviewOrderPage } from '@/lib/admin/reviewOrderData'

import { ReviewOrderBoard } from './ReviewOrderBoard'

const TITLE = 'จัดลำดับรีวิว'

/**
 * The review order page (`<ADMIN_ROUTE>/review-order`, registered in payload.config.ts). Payload neither redirects
 * signed-out visitors away from a custom view nor wraps it in the back office's template, so the view does both itself.
 */
export async function ReviewOrderView({ i18n, initPageResult, params, payload, searchParams, user, viewActions }: AdminViewServerProps): Promise<React.JSX.Element> {
  const { locale, permissions, req, visibleEntities } = initPageResult
  if (!req.user) redirect(`${ADMIN_ROUTE}/login?redirect=${encodeURIComponent(`${ADMIN_ROUTE}/review-order`)}`)

  const book = typeof searchParams?.book === 'string' ? searchParams.book : undefined
  const data = await loadReviewOrderPage(payload, book, req)
  // A fresh key on every server render: after a save or "โหลดลำดับล่าสุด" the board starts again from the stored order.
  const renderToken = crypto.randomUUID()

  return (
    <DefaultTemplate
      i18n={i18n}
      locale={locale}
      params={params}
      payload={payload}
      permissions={permissions}
      req={req}
      searchParams={searchParams}
      user={user}
      // The header's buttons (the flags, log out): Payload hands them to this view, which draws the template itself.
      viewActions={viewActions}
      viewType="reviewOrder"
      // Copies, as Payload's own views pass them: React 19 refuses the read-only originals.
      visibleEntities={{ collections: [...visibleEntities.collections], globals: [...visibleEntities.globals] }}
    >
      <SetStepNav nav={[{ label: TITLE }]} />
      <Gutter className="review-order">
        <h1 className="review-order__title">{TITLE}</h1>
        <ReviewOrderBoard key={`${data.bookId}:${renderToken}`} {...data} renderToken={renderToken} />
      </Gutter>
    </DefaultTemplate>
  )
}
