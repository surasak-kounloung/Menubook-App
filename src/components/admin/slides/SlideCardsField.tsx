'use client'

import {
  ArrayField,
  DraggableSortable,
  DraggableSortableItem,
  useField,
  useForm,
  useFormFields,
  useLocale,
  useModal,
} from '@payloadcms/ui'
import type { ArrayFieldClientProps } from 'payload'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { slideSummary } from '@/lib/admin/slideCards'

import { imageIdOf, SlideCard } from './SlideCard'
import { DeleteSlideModal, MoveSlideModal, type SlideMenuAction } from './SlideCardMenu'
import { useSlideMedia } from './useSlideMedia'

type Mode = 'cards' | 'list'

/**
 * The `slides` field as a grid of cards. "แบบรายการ (ละเอียด)" shows Payload's own array field instead, with the
 * old row labels, for the links on an image and anything else the cards do not offer. Every page opens on the cards.
 * Dragging and the card menu move and remove rows with the form's own row actions, so nothing is stored until save.
 */
export function SlideCardsField(props: ArrayFieldClientProps): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('cards')
  const { disabled, errorPaths = [], path, rows = [] } = useField<number>({ hasRows: true, potentiallyStalePath: props.path })
  const { dispatchFields, moveFieldRow, removeFieldRow } = useForm()
  const { openModal } = useModal()
  const { code: localeCode } = useLocale()
  const count = rows.length
  // As in Payload's array field: while the form saves or loads, a change would be undone by the server's answer.
  const locked = Boolean(props.readOnly) || disabled
  // The row a move or delete dialog acts on, by id: its index is read again when the dialog confirms.
  const [target, setTarget] = useState<string | null>(null)
  const targetIndex = target === null ? -1 : rows.findIndex((row) => row.id === target)
  // The row to scroll to once the list view is shown ("แก้ลิงก์บนรูป").
  const revealRow = useRef<number | null>(null)
  const moveSlug = `slide-move-${path}`
  const deleteSlug = `slide-delete-${path}`

  // Primitive selections, so a change elsewhere in the form does not re-render the grid.
  const hidden = useFormFields(([fields]) => {
    let total = 0
    for (let i = 0; i < count; i++) if (fields?.[`${path}.${i}.visible`]?.value === false) total++
    return total
  })
  const imageIds = useFormFields(([fields]) =>
    Array.from({ length: count }, (_, i) => imageIdOf(fields?.[`${path}.${i}.image`]?.value) ?? '').join(','),
  )
  const mediaById = useSlideMedia(imageIds.split(',').filter((id) => id !== ''))

  const move = useCallback(
    (from: number, to: number) => {
      if (from >= 0 && to >= 0 && from !== to) moveFieldRow({ path, moveFromIndex: from, moveToIndex: to })
    },
    [moveFieldRow, path],
  )

  const onAction = (index: number, action: SlideMenuAction) => {
    if (action === 'first') move(index, 0)
    else if (action === 'last') move(index, count - 1)
    else if (action === 'links') {
      dispatchFields({
        type: 'SET_ROW_COLLAPSED',
        path,
        updatedRows: rows.map((row, i) => ({ ...row, collapsed: i === index ? false : row.collapsed })),
      })
      revealRow.current = index
      setMode('list')
    } else {
      setTarget(rows[index].id)
      openModal(action === 'position' ? moveSlug : deleteSlug)
    }
  }

  useEffect(() => {
    if (mode !== 'list' || revealRow.current === null) return
    // Payload's array row is `<path with - for .>-row-<index>`; scroll to it as Payload's own scrollToID does.
    const element = document.getElementById(`${path.split('.').join('-')}-row-${revealRow.current}`)
    revealRow.current = null
    if (element) window.scrollBy({ behavior: 'smooth', top: element.getBoundingClientRect().top - 100 })
  }, [mode, path])

  const viewButton = (value: Mode, label: string) => (
    <button
      aria-pressed={mode === value}
      className="slide-cards__view"
      onClick={() => setMode(value)}
      type="button"
    >
      {label}
    </button>
  )
  // Task 6 wires this button to the image picker.
  const addButton = (
    <button className="slide-cards__add" disabled type="button">
      + เพิ่มสไลด์
    </button>
  )

  return (
    <div className={`slide-cards slide-cards--${mode}`}>
      <div className="slide-cards__header">
        {mode === 'cards' ? <h3 className="slide-cards__label">สไลด์</h3> : null}
        <p className="slide-cards__summary">{slideSummary(count, hidden, localeCode)}</p>
        <div aria-label="มุมมอง" className="slide-cards__views" role="group">
          {viewButton('cards', 'แบบการ์ด')}
          {viewButton('list', 'แบบรายการ (ละเอียด)')}
        </div>
        {mode === 'cards' && count > 0 ? addButton : null}
      </div>
      {mode === 'list' ? (
        <ArrayField {...props} />
      ) : count === 0 ? (
        <div className="slide-cards__empty">
          <p>ยังไม่มีสไลด์ในภาษานี้</p>
          {addButton}
        </div>
      ) : (
        <DraggableSortable
          className="slide-cards__grid"
          ids={rows.map((row) => row.id)}
          onDragEnd={({ moveFromIndex, moveToIndex }) => move(moveFromIndex, moveToIndex)}
        >
          {rows.map((row, index) => (
            <DraggableSortableItem disabled={locked} id={row.id} key={row.id}>
              {(sortable) => (
                <SlideCard
                  count={count}
                  hasError={errorPaths.some((errorPath) => errorPath.startsWith(`${path}.${index}.`))}
                  index={index}
                  mediaById={mediaById}
                  onAction={(action) => onAction(index, action)}
                  path={path}
                  readOnly={locked}
                  row={row}
                  sortable={sortable}
                />
              )}
            </DraggableSortableItem>
          ))}
        </DraggableSortable>
      )}
      <MoveSlideModal
        count={count}
        number={targetIndex + 1}
        onMove={(index) => move(targetIndex, index)}
        slug={moveSlug}
      />
      <DeleteSlideModal
        number={targetIndex + 1}
        onDelete={() => {
          if (targetIndex >= 0) removeFieldRow({ path, rowIndex: targetIndex })
        }}
        slug={deleteSlug}
      />
    </div>
  )
}
