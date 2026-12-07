'use client'

import { useForm, useFormFields, type useDraggableSortable } from '@payloadcms/ui'
import type { Row } from 'payload'
import React, { useCallback, useMemo } from 'react'

import { pickImage } from '@/lib/mediaUrl'
import type { Media } from '@/payload-types'

import { SlideCardMenu, type SlideMenuAction } from './SlideCardMenu'

/** The media id held by an upload field's form value (an id, or a populated document), as a string. */
export function imageIdOf(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return typeof id === 'number' || typeof id === 'string' ? String(id) : null
  }
  return typeof value === 'number' || typeof value === 'string' ? String(value) : null
}

type Sortable = ReturnType<typeof useDraggableSortable>

/**
 * The whole card is its drag handle except its controls (and the menu portalled from it), where a press stays a
 * click. Only the mouse and touch drag; from the keyboard the ⋯ menu moves a slide, so dnd-kit's keyboard listener
 * and its button role are left off the card, which holds buttons of its own.
 */
function pointerDragListeners(listeners: Sortable['listeners'] | undefined): React.DOMAttributes<HTMLDivElement> {
  if (!listeners) return {}
  const fromControl = (event: React.SyntheticEvent) =>
    event.target instanceof Element && event.target.closest('button, a, input') !== null
  return {
    onMouseDown: (event) => {
      if (!fromControl(event)) listeners.onMouseDown?.(event)
    },
    onTouchStart: (event) => {
      if (!fromControl(event)) listeners.onTouchStart?.(event)
    },
  }
}

type Props = {
  /** Path of the slides array in the form, e.g. `slides`. */
  path: string
  index: number
  /** Number of slides in the array. */
  count: number
  row: Row
  mediaById: Map<string, Media>
  hasError: boolean
  /** The field is read-only, or the form is saving or loading: nothing on the card may change the form. */
  readOnly?: boolean
  /** From Payload's DraggableSortableItem. */
  sortable?: Sortable
  onAction: (action: SlideMenuAction) => void
}

/** One slide as a card. It reads and writes the form state of its row only; nothing is stored until Payload saves. */
export function SlideCard({
  path,
  index,
  count,
  row,
  mediaById,
  hasError,
  readOnly = false,
  sortable,
  onAction,
}: Props): React.JSX.Element {
  const rowPath = `${path}.${index}`
  const imageId = useFormFields(([fields]) => imageIdOf(fields?.[`${rowPath}.image`]?.value))
  const visible = useFormFields(([fields]) => fields?.[`${rowPath}.visible`]?.value !== false)
  const links = useFormFields(([fields]) => fields?.[`${rowPath}.hotspots`]?.rows?.length ?? 0)
  const { dispatchFields, setModified } = useForm()
  const dragListeners = useMemo(() => pointerDragListeners(readOnly ? undefined : sortable?.listeners), [readOnly, sortable?.listeners])

  const toggleVisible = useCallback(() => {
    dispatchFields({ type: 'UPDATE', path: `${rowPath}.visible`, value: !visible })
    setModified(true)
  }, [dispatchFields, rowPath, setModified, visible])

  const number = index + 1
  const media = imageId ? mediaById.get(imageId) : undefined
  const thumb = pickImage(media, 'thumb')
  const filename = media?.filename ?? ''
  const className = [
    'slide-card',
    visible ? null : 'slide-card--hidden',
    hasError ? 'slide-card--error' : null,
    readOnly ? null : 'slide-card--draggable',
    sortable?.isDragging ? 'slide-card--dragging' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={className}
      data-index={index}
      data-row-id={row.id}
      ref={sortable?.setNodeRef}
      style={{ transform: sortable?.transform, transition: sortable?.transition }}
      {...dragListeners}
    >
      <div className="slide-card__media">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- an admin thumbnail served from /media
          <img alt="" className="slide-card__image" draggable={false} loading="lazy" src={thumb.url} />
        ) : imageId ? (
          <span aria-hidden className="slide-card__placeholder" />
        ) : (
          <span className="slide-card__empty">
            ยังไม่มีรูป
            {/* Task 6 wires this button to the image picker. */}
            <button className="slide-card__pick" disabled type="button">
              เลือกรูป
            </button>
          </span>
        )}
        <span className="slide-card__number">{number}</span>
        {links > 0 ? <span className="slide-card__links">ลิงก์ {links}</span> : null}
        {visible ? null : <span className="slide-card__hidden">ซ่อนอยู่</span>}
      </div>
      <span className="slide-card__filename" title={filename || undefined}>
        {filename}
      </span>
      <div className="slide-card__actions">
        {/* A fixed name; the state is only in aria-checked (the visible text alone would read "ซ่อน, off"). */}
        <button
          aria-checked={visible}
          aria-label={`แสดงสไลด์ ${number}`}
          className="slide-card__switch"
          disabled={readOnly}
          onClick={toggleVisible}
          role="switch"
          type="button"
        >
          <span aria-hidden className="slide-card__switch-track" />
          {visible ? 'แสดง' : 'ซ่อน'}
        </button>
        {imageId ? (
          // Task 6 wires this button to the image picker.
          <button className="slide-card__change" disabled type="button">
            เปลี่ยนรูป
          </button>
        ) : null}
        <SlideCardMenu count={count} disabled={readOnly} number={number} onAction={onAction} />
      </div>
      {hasError ? <p className="slide-card__error">มีข้อผิดพลาด แก้ได้ในมุมมองรายการ</p> : null}
    </div>
  )
}
