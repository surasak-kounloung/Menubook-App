'use client'

import { Button, DraggableSortable, DraggableSortableItem, toast, useModal, useRouteTransition } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useRef, useState } from 'react'

import type { ReviewOrderBody, ReviewOrderResult } from '@/endpoints/reviewOrder'
import { ADMIN_ROUTE } from '@/lib/adminRoute'
import type { ReviewOrderPageData } from '@/lib/admin/reviewOrderData'
import { countMoved, moveId } from '@/lib/admin/reviewOrderBoard'

import { MoveSlideModal } from '../slides/SlideCardMenu'
import { ReviewOrderCard, type ReviewMenuAction } from './ReviewOrderCard'
import { useLeaveGuard } from './useLeaveGuard'

/** How long a card just moved stays highlighted. */
const MOVED_MS = 2000
const MOVE_SLUG = 'review-order-move'
const SAVE_FAILED = 'บันทึกลำดับไม่สำเร็จ ลองอีกครั้ง'

type Problem = { kind: 'order-changed' | 'set-changed' | 'failed'; message: string }

/** The server's own words when its answer carries them (it answers in Thai), or the page's. */
function failureMessage(result: unknown): string {
  const message = (result as { message?: unknown } | null)?.message
  return typeof message === 'string' && message !== '' ? message : SAVE_FAILED
}

type Props = ReviewOrderPageData & {
  /** New on every server render: the view keys the board with it, so a reload starts the board again from the server's order. */
  renderToken: string
}

/**
 * The cards of one book in their order, to rearrange by dragging or with each card's ⋯ menu. Nothing is stored until
 * "บันทึกลำดับ", which sends the book's whole order in one request (POST /api/reviews/order); the order the page loaded
 * goes with it, so that a change made elsewhere meanwhile is noticed rather than overwritten.
 */
export function ReviewOrderBoard({ tabs, bookId, cards }: Props): React.JSX.Element {
  const router = useRouter()
  const { isTransitioning, startRouteTransition } = useRouteTransition()
  const { openModal } = useModal()
  // The order last loaded or saved, and the order on the page.
  const [loaded, setLoaded] = useState(() => cards.map((card) => card.id))
  const [ids, setIds] = useState(() => cards.map((card) => card.id))
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  // The card just moved; `reveal`: moved by its menu, so it may now be out of sight.
  const [moved, setMoved] = useState<{ id: number; reveal: boolean } | null>(null)
  // The card the position dialog moves, by id: its index is read again when the dialog confirms.
  const [target, setTarget] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const cardById = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards])
  const count = ids.length
  const movedCount = countMoved(loaded, ids)
  const dirty = movedCount > 0
  // While the page saves, or loads again (another book, the latest order): a change then would be lost.
  const locked = saving || isTransitioning
  const targetIndex = target === null ? -1 : ids.indexOf(target)

  const { confirmLeave, modal: leaveModal } = useLeaveGuard(dirty)

  const reload = () => startRouteTransition(() => router.refresh())

  const switchBook = async (id: number) => {
    if (id === bookId) return
    if (dirty && !(await confirmLeave())) return
    startRouteTransition(() => router.push(`?book=${id}`))
  }

  const move = (from: number, to: number, reveal: boolean) => {
    if (from < 0 || to < 0 || from === to) return
    // A failed save's message is old news once the order changes again; a conflict still waits for the user's choice.
    if (problem?.kind === 'failed') setProblem(null)
    setMoved({ id: ids[from], reveal })
    setIds(moveId(ids, from, to))
  }

  const onAction = (index: number, action: ReviewMenuAction) => {
    if (action === 'first') move(index, 0, true)
    else if (action === 'last') move(index, count - 1, true)
    else if (action === 'position') {
      setTarget(ids[index])
      openModal(MOVE_SLUG)
    } else window.open(`${ADMIN_ROUTE}/collections/reviews/${ids[index]}`, '_blank', 'noopener')
  }

  const cancel = () => {
    setIds(loaded)
    setProblem(null)
  }

  const save = async (force: boolean) => {
    if (bookId === null) return
    const body: ReviewOrderBody = { book: bookId, ids, loaded, ...(force ? { force: true } : {}) }
    setSaving(true)
    setProblem(null)
    try {
      const response = await fetch('/api/reviews/order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const result = (await response.json().catch(() => null)) as ReviewOrderResult | null
      if (response.status === 200 && result?.status === 200) {
        setLoaded(result.ids)
        setIds(result.ids)
        toast.success('บันทึกลำดับแล้ว')
        reload()
      } else if (response.status === 409 && result?.status === 409) {
        setProblem({ kind: result.code, message: result.message })
      } else {
        setProblem({ kind: 'failed', message: failureMessage(result) })
      }
    } catch {
      setProblem({ kind: 'failed', message: SAVE_FAILED })
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (moved === null) return
    if (moved.reveal) rootRef.current?.querySelector(`[data-review-id="${moved.id}"]`)?.scrollIntoView({ block: 'nearest' })
    const timer = setTimeout(() => setMoved(null), MOVED_MS)
    return () => clearTimeout(timer)
  }, [moved])

  if (tabs.length === 0) {
    return (
      <div className="review-order__empty">
        <p>ยังไม่มีรีวิว</p>
      </div>
    )
  }

  return (
    <div className="review-order__board" ref={rootRef}>
      <div className="review-order__bar">
        <div className="review-order__toolbar">
          <div aria-label="สมุด" className="review-order__tabs" role="tablist">
            {tabs.map((tab) => (
              <button
                aria-selected={tab.id === bookId}
                className="review-order__tab"
                disabled={locked}
                id={`review-order-tab-${tab.id}`}
                key={tab.id}
                onClick={() => void switchBook(tab.id)}
                role="tab"
                type="button"
              >
                {`${tab.name} · ${tab.count}`}
              </button>
            ))}
          </div>
          {dirty ? <span className="review-order__moved">{`ย้ายแล้ว ${movedCount} รายการ ยังไม่บันทึก`}</span> : null}
          <div className="review-order__actions">
            <Button buttonStyle="secondary" disabled={!dirty || locked} margin={false} onClick={cancel} size="medium">
              ยกเลิก
            </Button>
            <Button disabled={!dirty || locked} margin={false} onClick={() => void save(false)} size="medium">
              {saving ? 'กำลังบันทึก…' : 'บันทึกลำดับ'}
            </Button>
          </div>
        </div>
        {problem ? (
          <div className="review-order__alert" role="alert">
            <p>{problem.message}</p>
            {problem.kind === 'order-changed' ? (
              <Button buttonStyle="secondary" disabled={locked} margin={false} onClick={() => void save(true)} size="small">
                บันทึกลำดับของฉันทับ
              </Button>
            ) : null}
            {problem.kind === 'failed' ? null : (
              <Button buttonStyle="secondary" disabled={locked} margin={false} onClick={reload} size="small">
                โหลดลำดับล่าสุด
              </Button>
            )}
          </div>
        ) : null}
      </div>
      <div aria-labelledby={`review-order-tab-${bookId}`} role="tabpanel">
        <DraggableSortable
          className="review-order__grid"
          ids={ids.map(String)}
          onDragEnd={({ moveFromIndex, moveToIndex }) => move(moveFromIndex, moveToIndex, false)}
        >
          {ids.map((id, index) => {
            const card = cardById.get(id)
            if (!card) return null
            return (
              <DraggableSortableItem disabled={locked} id={String(id)} key={id}>
                {(sortable) => (
                  <ReviewOrderCard
                    card={card}
                    count={count}
                    index={index}
                    locked={locked}
                    moved={moved?.id === id}
                    onAction={(action) => onAction(index, action)}
                    sortable={sortable}
                  />
                )}
              </DraggableSortableItem>
            )
          })}
        </DraggableSortable>
      </div>
      <MoveSlideModal
        count={count}
        heading={`ย้ายรีวิว ${targetIndex + 1}`}
        number={targetIndex + 1}
        onMove={(index) => move(targetIndex, index, true)}
        slug={MOVE_SLUG}
      />
      {leaveModal}
    </div>
  )
}
