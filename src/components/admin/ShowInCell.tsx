'use client'

import type { DefaultCellComponentProps, SelectFieldClient } from 'payload'
import React from 'react'

/** The list cell of the languages a review shows in: their labels in the options' order, or that it shows nowhere. */
export function ShowInCell({ cellData, field }: DefaultCellComponentProps<SelectFieldClient>): React.JSX.Element {
  const selected: unknown[] = Array.isArray(cellData) ? cellData : []
  const labels = field.options.flatMap((option) => {
    const { label, value } = typeof option === 'string' ? { label: option, value: option } : option
    return selected.includes(value) ? [typeof label === 'string' ? label : value] : []
  })
  return <span>{labels.length > 0 ? labels.join(', ') : 'ไม่แสดง'}</span>
}
