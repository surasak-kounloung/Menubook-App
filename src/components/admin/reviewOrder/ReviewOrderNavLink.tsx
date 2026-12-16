'use client'

import { Link } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import React, { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

import { ADMIN_ROUTE } from '@/lib/adminRoute'

const HREF = `${ADMIN_ROUTE}/review-order`
const LABEL = 'จัดลำดับรีวิว'
// Payload's own menu item of the reviews list.
const REVIEWS_ID = 'nav-reviews'

// Nothing to subscribe to: React reads the snapshot again on every render and after commit, which is what moves the
// link into place once the menu has had its first commit (the item "รีวิว" is not there before that).
const noSubscription = () => () => {}
const hasReviewsItem = () => document.getElementById(REVIEWS_ID) !== null
// On the server, and while the page hydrates, there is no menu to read: nothing is drawn.
const unknown = () => null

/**
 * The menu item "จัดลำดับรีวิว", right after "รีวิว" in the same menu group. Payload only offers a slot after all the
 * groups (`afterNavLinks`), so the item is drawn into a box this component puts after Payload's "รีวิว" item. Payload
 * swaps that item between a link and a plain box as the reviews list opens and closes, and the new one lands after the
 * box: the box is put back after it whenever the group's items change, and on every page change. Without a "รีวิว"
 * item (no access to reviews), the item stays in the slot.
 */
export function ReviewOrderNavLink(): React.JSX.Element | null {
  const pathname = usePathname()
  const afterReviews = useSyncExternalStore(noSubscription, hasReviewsItem, unknown)
  const [box] = useState(() => {
    if (typeof document === 'undefined') return null
    const element = document.createElement('div')
    element.className = 'review-order-nav'
    return element
  })

  // Before the browser paints, so that the item never shows anywhere else.
  useLayoutEffect(() => {
    const parent = document.getElementById(REVIEWS_ID)?.parentElement
    if (!box || !afterReviews || !parent) return
    const keepAfterReviews = () => {
      const reviews = document.getElementById(REVIEWS_ID)
      if (reviews && reviews.nextSibling !== box) reviews.after(box)
    }
    keepAfterReviews()
    const observer = new MutationObserver(keepAfterReviews)
    observer.observe(parent, { childList: true })
    return () => observer.disconnect()
  }, [afterReviews, box, pathname])

  // The box leaves the menu with the component.
  useEffect(() => () => box?.remove(), [box])

  if (afterReviews === null || box === null) return null
  // As Payload draws the item of the open collection: a plain box, with the indicator before the label.
  const item =
    pathname === HREF ? (
      <div className="nav__link" id="nav-review-order">
        <div className="nav__link-indicator" />
        <span className="nav__link-label">{LABEL}</span>
      </div>
    ) : (
      <Link className="nav__link" href={HREF} id="nav-review-order" prefetch={false}>
        <span className="nav__link-label">{LABEL}</span>
      </Link>
    )
  return afterReviews ? createPortal(item, box) : item
}
