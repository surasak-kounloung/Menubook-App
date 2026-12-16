'use client'

import { CheckIcon, FieldDescription, FieldLabel, useField } from '@payloadcms/ui'
import type { SelectFieldClientComponent } from 'payload'
import React, { useId } from 'react'

import { FlagCN, FlagGB, FlagTH } from './flags'

const FLAGS: Record<string, (props: { className?: string }) => React.JSX.Element> = { cn: FlagCN, en: FlagGB, th: FlagTH }

/**
 * The languages a review shows in, as one tick box per language instead of Payload's multi-select. The value keeps the
 * order of the options whatever order the boxes are ticked in. The boxes reuse the markup and classes of Payload's
 * checkbox, but not its component: that one names the input after its form name (`aria-labelledby`/`title`), so
 * screen readers would read "showIn-th" instead of the language.
 */
export const ShowInField: SelectFieldClientComponent = ({ field, path, readOnly }) => {
  const { value, setValue, disabled } = useField<string[]>({ path })
  const labelId = useId()
  const locked = Boolean(readOnly || disabled)
  const selected = Array.isArray(value) ? value : []
  const options = field.options.map((option) =>
    typeof option === 'string' ? { label: option, value: option } : { label: option.label, value: option.value },
  )
  const toggle = (code: string) =>
    setValue(options.map((option) => option.value).filter((v) => (v === code ? !selected.includes(v) : selected.includes(v))))

  return (
    <div className="field-type show-in-field">
      <span id={labelId}>
        <FieldLabel as="span" label={field.label} path={path} />
      </span>
      <div aria-labelledby={labelId} className="show-in-field__options" role="group">
        {options.map((option) => {
          const Flag = FLAGS[option.value]
          const id = `field-${path.replace(/\./g, '__')}-${option.value}`
          const checked = selected.includes(option.value)
          const className = ['checkbox-input', checked && 'checkbox-input--checked', locked && 'checkbox-input--read-only']
          return (
            <div className={className.filter(Boolean).join(' ')} key={option.value}>
              <div className="checkbox-input__input">
                <input checked={checked} disabled={locked} id={id} onChange={() => toggle(option.value)} type="checkbox" />
                <span className="checkbox-input__icon check">{checked ? <CheckIcon /> : null}</span>
              </div>
              <label className="field-label show-in-field__label" htmlFor={id}>
                {Flag ? <Flag /> : null}
                {typeof option.label === 'string' ? option.label : option.value}
              </label>
            </div>
          )
        })}
      </div>
      <FieldDescription description="ไม่ติ๊กเลย = ไม่แสดงในทุกภาษา" path={path} />
    </div>
  )
}
