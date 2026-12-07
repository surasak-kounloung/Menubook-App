'use client'

import { Button, ConfirmationModal, Modal, Popup, PopupList, useModal } from '@payloadcms/ui'
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'

import { parsePosition } from '@/lib/admin/slideCards'

export type SlideMenuAction = 'first' | 'last' | 'position' | 'links' | 'delete'

const ITEMS: { action: SlideMenuAction; label: string }[] = [
  { action: 'first', label: 'ย้ายไปแรกสุด' },
  { action: 'last', label: 'ย้ายไปท้ายสุด' },
  { action: 'position', label: 'ย้ายไปลำดับที่…' },
  { action: 'links', label: 'แก้ลิงก์บนรูป' },
  { action: 'delete', label: 'ลบสไลด์' },
]

/** As Payload's ConfirmationModal outside a drawer: `drawerZBase` (100) + edit depth 1. */
const MODAL_Z_INDEX = 101

type MenuProps = {
  /** The card's 1-based number. */
  number: number
  count: number
  disabled: boolean
  onAction: (action: SlideMenuAction) => void
}

/**
 * The card's ⋯ button and its menu, in Payload's popup. The button is our own so that it carries its name and
 * state; the popup follows `open` through `forceOpen` and reports each way it closes itself (a press outside it,
 * Escape, a chosen item) through `onToggleClose`.
 */
export function SlideCardMenu({ number, count, disabled, onAction }: MenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // A press on the button while the menu is open already closed it (the popup saw a press outside itself).
  const pressedWhileOpen = useRef(false)
  const focusFirstItem = useRef(false)

  const onToggleClose = useCallback(() => {
    // Closed with Escape: focus goes back to the button rather than to the page.
    if (menuRef.current?.contains(document.activeElement)) buttonRef.current?.focus()
    setOpen(false)
  }, [])

  // Opened from the keyboard: focus the first item, as a menu button does. The popup shows its content a render
  // after `forceOpen` changes, so wait (a few frames at most) until the item can take focus.
  useEffect(() => {
    if (!open || !focusFirstItem.current) return
    focusFirstItem.current = false
    let frame = 0
    let tries = 0
    const focusFirst = () => {
      const item = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      if (item && item.getClientRects().length > 0) item.focus()
      else if (++tries < 10) frame = requestAnimationFrame(focusFirst)
    }
    frame = requestAnimationFrame(focusFirst)
    return () => cancelAnimationFrame(frame)
  }, [open])

  const enabled: Record<SlideMenuAction, boolean> = {
    first: number > 1,
    last: number < count,
    position: count > 1,
    links: true,
    delete: true,
  }
  const label = `ตัวเลือกสไลด์ ${number}`

  return (
    <span className="slide-card__menu-anchor">
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        className="slide-card__menu"
        disabled={disabled}
        onClick={(event) => {
          const fromKeyboard = event.detail === 0
          if (!fromKeyboard && pressedWhileOpen.current) {
            pressedWhileOpen.current = false
            return
          }
          focusFirstItem.current = fromKeyboard && !open
          setOpen(!open)
        }}
        onMouseDown={() => {
          pressedWhileOpen.current = open
        }}
        ref={buttonRef}
        type="button"
      >
        ⋯
      </button>
      <Popup
        buttonType="none"
        className="slide-card__menu-popup"
        forceOpen={open && !disabled}
        horizontalAlign="right"
        onToggleClose={onToggleClose}
        render={() =>
          open ? (
            // The items close the menu themselves (data-popup-prevent-close): if the popup closed it on the click, the
            // item would be unmounted before React could deliver that click to it.
            <div aria-label={label} data-popup-prevent-close ref={menuRef} role="menu">
              <PopupList.ButtonGroup buttonSize="small">
                {ITEMS.map(({ action, label: itemLabel }) => (
                  <button
                    className={`popup-button-list__button${enabled[action] ? '' : ' popup-button-list__disabled'}`}
                    disabled={!enabled[action]}
                    key={action}
                    onClick={() => {
                      buttonRef.current?.focus()
                      setOpen(false)
                      onAction(action)
                    }}
                    role="menuitem"
                    type="button"
                  >
                    {itemLabel}
                  </button>
                ))}
              </PopupList.ButtonGroup>
            </div>
          ) : null
        }
        size="fit-content"
      />
    </span>
  )
}

type MoveProps = {
  slug: string
  /** The 1-based number of the slide being moved. */
  number: number
  count: number
  /** Called with the new 0-based index once the typed position is valid; the dialog then closes. */
  onMove: (index: number) => void
}

/** "ย้ายไปลำดับที่…": asks for the new position and stays open until it is a whole number from 1 to `count`. */
export function MoveSlideModal(props: MoveProps): React.JSX.Element | null {
  const { isModalOpen } = useModal()
  if (!isModalOpen(props.slug)) return null
  // Mounted only while open, so each opening starts empty.
  return <MoveSlideDialog {...props} />
}

function MoveSlideDialog({ slug, number, count, onMove }: MoveProps): React.JSX.Element {
  const { closeModal } = useModal()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const id = useId()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    // The dialog is portalled out of Payload's document form, but React still bubbles this submit to it.
    event.stopPropagation()
    const result = parsePosition(value, count)
    if ('error' in result) {
      setError(result.error)
      return
    }
    closeModal(slug)
    onMove(result.index)
  }

  return (
    <Modal
      aria-labelledby={`${id}-heading`}
      className="confirmation-modal slide-move-modal"
      closeOnBlur={false}
      slug={slug}
      style={{ zIndex: MODAL_Z_INDEX }}
    >
      <form className="confirmation-modal__wrapper" noValidate onSubmit={submit}>
        <div className="confirmation-modal__content">
          <h1 id={`${id}-heading`}>ย้ายสไลด์ {number}</h1>
          <label className="slide-move-modal__label" htmlFor={`${id}-input`}>
            ลำดับใหม่
          </label>
          <input
            aria-describedby={error ? `${id}-error` : undefined}
            aria-invalid={error ? true : undefined}
            className="slide-move-modal__input"
            id={`${id}-input`}
            inputMode="numeric"
            max={count}
            min={1}
            onChange={(event) => {
              setValue(event.target.value)
              setError(null)
            }}
            step={1}
            type="number"
            value={value}
          />
          {error ? (
            <p className="slide-move-modal__error" id={`${id}-error`} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="confirmation-modal__controls">
          <Button buttonStyle="secondary" onClick={() => closeModal(slug)} size="large" type="button">
            ยกเลิก
          </Button>
          <Button size="large" type="submit">
            ย้าย
          </Button>
        </div>
      </form>
    </Modal>
  )
}

type DeleteProps = {
  slug: string
  /** The 1-based number of the slide to delete. */
  number: number
  onDelete: () => void
}

/** "ลบสไลด์": Payload's confirmation, saying that only the slide goes and its image stays in the library. */
export function DeleteSlideModal({ slug, number, onDelete }: DeleteProps): React.JSX.Element {
  return (
    <ConfirmationModal
      body="สไลด์นี้จะหายจากหน้านี้เมื่อกดบันทึก รูปยังอยู่ในคลังรูป"
      cancelLabel="ยกเลิก"
      confirmLabel="ลบสไลด์"
      heading={`ลบสไลด์ ${number}?`}
      modalSlug={slug}
      onConfirm={onDelete}
    />
  )
}
