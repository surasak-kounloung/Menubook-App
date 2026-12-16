'use client'

import React, { useMemo } from 'react'

import type { ReviewOrderCardData } from '@/lib/admin/reviewOrderData'

import { pointerDragListeners, type Sortable } from '../slides/SlideCard'
import { MenuButton } from '../slides/SlideCardMenu'

export type ReviewMenuAction = 'first' | 'last' | 'position' | 'open'

type Props = {
  card: ReviewOrderCardData
  index: number
  /** Number of reviews in the book. */
  count: number
  /** The page saves or loads: the card can neither move nor open its menu. */
  locked: boolean
  /** Just moved: highlighted for a moment. */
  moved: boolean
  /** From Payload's DraggableSortableItem. */
  sortable?: Sortable
  onAction: (action: ReviewMenuAction) => void
}

/** One review as a card, laid out as a slide card: the card image, its place, its Thai tags and its languages. */
export function ReviewOrderCard({ card, index, count, locked, moved, sortable, onAction }: Props): React.JSX.Element {
  const dragListeners = useMemo(() => pointerDragListeners(locked ? undefined : sortable?.listeners), [locked, sortable?.listeners])
  const number = index + 1
  const label = `ตัวเลือกรีวิว ${number}`
  const hidden = card.showIn.length === 0
  const className = [
    'slide-card',
    'review-order-card',
    hidden ? 'review-order-card--hidden' : null,
    locked ? null : 'slide-card--draggable',
    moved ? 'review-order-card--moved' : null,
    sortable?.isDragging ? 'slide-card--dragging' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={className}
      data-review-id={card.id}
      ref={sortable?.setNodeRef}
      style={{ transform: sortable?.transform, transition: sortable?.transition }}
      {...dragListeners}
    >
      <div className="slide-card__media">
        {card.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- an admin thumbnail served from /media
          <img alt="" className="slide-card__image" draggable={false} loading="lazy" src={card.thumbUrl} />
        ) : (
          <span aria-hidden className="slide-card__placeholder" />
        )}
        <span className="slide-card__number">{number}</span>
      </div>
      <span className="slide-card__filename review-order-card__tags" title={card.tags || undefined}>
        {card.tags}
      </span>
      <div className="slide-card__actions">
        <span className="review-order-card__langs">
          {hidden ? (
            <span className="review-order-card__lang review-order-card__lang--off">ไม่แสดง</span>
          ) : (
            card.showIn.map((code) => (
              <span className="review-order-card__lang" key={code}>
                {code.toUpperCase()}
              </span>
            ))
          )}
        </span>
        <MenuButton
          buttonLabel={label}
          className="slide-card__menu"
          disabled={locked}
          items={[
            { key: 'first', label: 'ย้ายไปแรกสุด', disabled: number === 1, onSelect: () => onAction('first') },
            { key: 'last', label: 'ย้ายไปท้ายสุด', disabled: number === count, onSelect: () => onAction('last') },
            { key: 'position', label: 'ย้ายไปตำแหน่งที่…', disabled: count === 1, onSelect: () => onAction('position') },
            { key: 'open', label: 'เปิดแก้ไขรีวิวนี้', onSelect: () => onAction('open') },
          ]}
          menuLabel={label}
        >
          ⋯
        </MenuButton>
      </div>
    </div>
  )
}
