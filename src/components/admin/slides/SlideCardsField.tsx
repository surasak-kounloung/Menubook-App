'use client'

import { ArrayField, useField, useFormFields, useLocale } from '@payloadcms/ui'
import type { ArrayFieldClientProps } from 'payload'
import React, { useState } from 'react'

import { slideSummary } from '@/lib/admin/slideCards'

import { imageIdOf, SlideCard } from './SlideCard'
import { useSlideMedia } from './useSlideMedia'

type Mode = 'cards' | 'list'

/**
 * The `slides` field as a grid of cards. "แบบรายการ (ละเอียด)" shows Payload's own array field instead, with the
 * old row labels, for the links on an image and anything else the cards do not offer. Every page opens on the cards.
 */
export function SlideCardsField(props: ArrayFieldClientProps): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('cards')
  const { errorPaths = [], path, rows = [] } = useField<number>({ hasRows: true, potentiallyStalePath: props.path })
  const { code: localeCode } = useLocale()
  const count = rows.length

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
        <div className="slide-cards__grid">
          {rows.map((row, index) => (
            <SlideCard
              hasError={errorPaths.some((errorPath) => errorPath.startsWith(`${path}.${index}.`))}
              index={index}
              key={row.id}
              mediaById={mediaById}
              path={path}
              readOnly={props.readOnly}
              row={row}
            />
          ))}
        </div>
      )}
    </div>
  )
}
