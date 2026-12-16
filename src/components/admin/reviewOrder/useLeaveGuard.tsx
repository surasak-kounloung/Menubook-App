'use client'

import { ConfirmationModal, useModal, useRouteTransition } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef } from 'react'

const LEAVE_SLUG = 'review-order-leave'
// The board's own links (it has none today) are part of the work, not a way out of it.
const BOARD_SELECTOR = '.review-order__board'

/**
 * Where a click on a link takes this tab, when that is another back-office page reached without a full page load;
 * otherwise null. Not counted: clicks that open a new tab or window or download a file, links to another site (the
 * browser's own question covers those, as a reload), and links to this very page (a hash only scrolls).
 */
function leavingTo(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (!(anchor instanceof HTMLAnchorElement) || anchor.closest(BOARD_SELECTOR)) return null
  if (anchor.hasAttribute('download') || (anchor.target !== '' && anchor.target !== '_self')) return null
  const url = new URL(anchor.href)
  const here = window.location
  if (url.origin !== here.origin || (url.pathname === here.pathname && url.search === here.search)) return null
  return url.pathname + url.search + url.hash
}

/**
 * Asks before unsaved work is left behind. While `dirty`: a reload or a closed tab gets the browser's own question, and a
 * click on a back-office link (the menu, the header's flags and log-out button, the breadcrumbs) is held until the user
 * answers the page's Thai question. A flag counts too: it only changes `?locale=`, but the page then loads again.
 * `confirmLeave` asks the same question for the page's own moves (another book); `modal` must be rendered.
 *
 * The browser's Back and Forward are not held, as on Payload's own edit pages: holding them means fighting Next.js's
 * router over the history.
 */
export function useLeaveGuard(dirty: boolean): { confirmLeave: () => Promise<boolean>; modal: React.ReactNode } {
  const router = useRouter()
  const { startRouteTransition } = useRouteTransition()
  const { isModalOpen, openModal } = useModal()
  // The open question's answer, given once.
  const pending = useRef<((leave: boolean) => void) | null>(null)
  const open = isModalOpen(LEAVE_SLUG)

  const finish = useCallback((leave: boolean) => {
    const resolve = pending.current
    pending.current = null
    resolve?.(leave)
  }, [])

  // Closed without an answer (Escape): the user stays.
  useEffect(() => {
    if (!open) finish(false)
  }, [finish, open])

  const confirmLeave = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        finish(false)
        pending.current = resolve
        openModal(LEAVE_SLUG)
      }),
    [finish, openModal],
  )

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    // In the capture phase, before React sees the click: neither Next.js's links nor the flags' own handler navigate.
    const onClick = (event: MouseEvent) => {
      const href = leavingTo(event)
      if (href === null) return
      event.preventDefault()
      event.stopPropagation()
      void confirmLeave().then((leave) => {
        if (leave) startRouteTransition(() => router.push(href))
      })
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [confirmLeave, dirty, router, startRouteTransition])

  const modal = (
    <ConfirmationModal
      body={null}
      cancelLabel="อยู่ต่อ"
      confirmLabel="ออกจากหน้านี้"
      heading="มีลำดับที่ยังไม่บันทึก ออกจากหน้านี้หรือไม่"
      modalSlug={LEAVE_SLUG}
      onCancel={() => finish(false)}
      onConfirm={() => finish(true)}
    />
  )

  return { confirmLeave, modal }
}
