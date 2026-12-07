'use client'

import {
  ArrayField,
  DraggableSortable,
  DraggableSortableItem,
  toast,
  useDocumentInfo,
  useField,
  useForm,
  useFormFields,
  useLocale,
  useModal,
  useRouteTransition,
} from '@payloadcms/ui'
import type { ArrayFieldClientProps } from 'payload'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { checkUploadFile, slideSummary } from '@/lib/admin/slideCards'

import { imageIdOf, SlideCard } from './SlideCard'
import { DeleteSlideModal, MoveSlideModal, type SlideMenuAction } from './SlideCardMenu'
import { ImageSourceButton, useImagePicker, type ImageSource } from './useImagePicker'
import { useSlideMedia } from './useSlideMedia'

type Mode = 'cards' | 'list'

/** How long a card just added stays highlighted. */
const NEW_CARD_MS = 2000

/** React bubbles events from portals (popups, dialogs) to their React parents: keep only those from this DOM node. */
const fromOwnNode = (event: React.SyntheticEvent) => (event.currentTarget as Node).contains(event.target as Node)

const carriesFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files')

/**
 * The `slides` field as a grid of cards. "แบบรายการ (ละเอียด)" shows Payload's own array field instead, with the
 * old row labels, for the links on an image and anything else the cards do not offer. Every page opens on the cards.
 * Dragging and the card menu move and remove rows with the form's own row actions, and new images go into the
 * slides' form state, so nothing about the page is stored until save (uploaded files are in the library at once).
 */
export function SlideCardsField(props: ArrayFieldClientProps): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('cards')
  const { disabled, errorPaths = [], path, rows = [] } = useField<number>({ hasRows: true, potentiallyStalePath: props.path })
  const { addFieldRow, dispatchFields, getField, moveFieldRow, removeFieldRow, setModified } = useForm()
  const { openModal } = useModal()
  const { setUploadStatus } = useDocumentInfo()
  const { code: localeCode } = useLocale()
  const { isTransitioning } = useRouteTransition()
  const count = rows.length
  // As in Payload's array field: while the form saves or loads, a change would be undone by the server's answer.
  // Likewise while another language (or page) loads: the view is replaced and a change then would be lost.
  const locked = Boolean(props.readOnly) || disabled || isTransitioning
  // The row a move or delete dialog acts on, by id: its index is read again when the dialog confirms.
  const [target, setTarget] = useState<string | null>(null)
  const targetIndex = target === null ? -1 : rows.findIndex((row) => row.id === target)
  // The row to scroll to once the list view is shown ("แก้ลิงก์บนรูป").
  const revealRow = useRef<number | null>(null)
  const moveSlug = `slide-move-${path}`
  const deleteSlug = `slide-delete-${path}`
  const schemaPath = props.schemaPath ?? props.field.name

  const { pickFromLibrary, uploadFiles, uploading, drawer } = useImagePicker()
  // While files upload, no other image can be picked: each batch adds its slides after the ones before it.
  const busy = uploading !== null
  // Files refused or not uploaded, shown until dismissed or until the next upload.
  const [errors, setErrors] = useState<string[]>([])
  // The last card added, highlighted for a moment. Its index is known when it is added; once its row is in the form,
  // the highlight follows the row's id, so it stays on that card when cards move.
  const [addedIndex, setAddedIndex] = useState<number | null>(null)
  const [newRowId, setNewRowId] = useState<string | null>(null)
  if (addedIndex !== null && addedIndex < count) {
    setAddedIndex(null)
    setNewRowId(rows[addedIndex].id)
  }
  const [dropping, setDropping] = useState(false)
  // dragenter and dragleave also come from the children the files pass over.
  const dragDepth = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)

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

  /** The ids of the images from `source`: picked in the library, or the files uploaded (refusals go to the errors). */
  const imagesFrom = async (source: ImageSource, multiple: boolean): Promise<(number | string)[]> => {
    if (source.from === 'library') return pickFromLibrary({ multiple })
    const { ids, errors: failed } = await uploadFiles(source.files)
    setErrors(failed)
    return ids
  }

  /**
   * Gives `apply` the ids of the images from `source`. While files upload, and until `apply` has put them in the form,
   * Payload's own upload status keeps its save button (and its save hotkey) disabled: a save then would leave them out.
   * Leaving the page then would lose them too, so a batch with a file to upload marks the form modified: Payload's
   * leave guard (its dialog, and the browser's warning when the tab closes) then asks first.
   */
  const withImages = async (source: ImageSource, multiple: boolean, apply: (ids: (number | string)[]) => void) => {
    // Changing an image takes the first file only.
    const files = source.from === 'files' ? (multiple ? source.files : source.files.slice(0, 1)) : null
    if (files) {
      setUploadStatus?.('uploading')
      if (files.some((file) => checkUploadFile(file) === null)) setModified(true)
    }
    try {
      apply(await imagesFrom(files ? { from: 'files', files } : source, multiple))
    } finally {
      if (files) setUploadStatus?.('idle')
    }
  }

  const addSlides = (source: ImageSource) =>
    withImages(source, true, (ids) => {
      if (ids.length === 0) return
      // The rows as they are now, not when the files were chosen.
      const start = getField(path)?.rows?.length ?? 0
      ids.forEach((id, k) =>
        addFieldRow({
          path,
          schemaPath,
          rowIndex: start + k,
          subFieldState: {
            image: { initialValue: id, value: id, valid: true },
            visible: { initialValue: true, value: true, valid: true },
          },
        }),
      )
      setAddedIndex(start + ids.length - 1)
    })

  const changeImage = (rowId: string, source: ImageSource) =>
    withImages(source, false, ([id]) => {
      if (id === undefined) return
      // Found by its id: the slide may have moved while the image was picked.
      const index = (getField(path)?.rows ?? []).findIndex((row) => row.id === rowId)
      if (index < 0) return
      dispatchFields({ type: 'UPDATE', path: `${path}.${index}.image`, value: id })
      setModified(true)
      // The links keep their boxes, which were placed on the old image.
      const links = getField(`${path}.${index}.hotspots`)?.rows?.length ?? 0
      if (links > 0) toast.warning(`สไลด์นี้มีลิงก์บนรูป ${links} จุด ตรวจตำแหน่งลิงก์ในมุมมองรายการ`)
    })

  useEffect(() => {
    if (newRowId === null) return
    rootRef.current
      ?.querySelector(`.slide-card[data-row-id="${newRowId}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = setTimeout(() => setNewRowId(null), NEW_CARD_MS)
    return () => clearTimeout(timer)
  }, [newRowId])

  // Image files dragged from the computer onto the cards add slides, as "อัปโหลดจากเครื่อง" does.
  const canDrop = !locked && !busy
  const dropZone: React.HTMLAttributes<HTMLDivElement> =
    mode === 'cards'
      ? {
          onDragEnter: (event) => {
            if (!carriesFiles(event) || !fromOwnNode(event)) return
            event.preventDefault()
            dragDepth.current++
            setDropping(canDrop)
          },
          onDragOver: (event) => {
            if (!carriesFiles(event) || !fromOwnNode(event)) return
            event.preventDefault()
            event.dataTransfer.dropEffect = canDrop ? 'copy' : 'none'
          },
          onDragLeave: (event) => {
            if (!carriesFiles(event) || !fromOwnNode(event)) return
            dragDepth.current = Math.max(0, dragDepth.current - 1)
            if (dragDepth.current === 0) setDropping(false)
          },
          onDrop: (event) => {
            if (!carriesFiles(event) || !fromOwnNode(event)) return
            event.preventDefault()
            dragDepth.current = 0
            setDropping(false)
            if (canDrop) void addSlides({ from: 'files', files: Array.from(event.dataTransfer.files) })
          },
        }
      : {}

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
  const addButton = (
    <ImageSourceButton
      className="slide-cards__add"
      disabled={locked || busy}
      label="+ เพิ่มสไลด์"
      multiple
      onPick={(source) => void addSlides(source)}
    />
  )

  return (
    <>
      <div
        className={['slide-cards', `slide-cards--${mode}`, dropping ? 'slide-cards--drop' : null].filter(Boolean).join(' ')}
        ref={rootRef}
        {...dropZone}
      >
        <div className="slide-cards__header">
          {mode === 'cards' ? <h3 className="slide-cards__label">สไลด์</h3> : null}
          <p className="slide-cards__summary">{slideSummary(count, hidden, localeCode)}</p>
          {uploading ? (
            <p className="slide-cards__progress" role="status">
              กำลังอัปโหลด {uploading.done}/{uploading.total}
            </p>
          ) : null}
          <div aria-label="มุมมอง" className="slide-cards__views" role="group">
            {viewButton('cards', 'แบบการ์ด')}
            {viewButton('list', 'แบบรายการ (ละเอียด)')}
          </div>
          {mode === 'cards' && count > 0 ? addButton : null}
        </div>
        {errors.length > 0 ? (
          <div className="slide-cards__errors" role="alert">
            <ul>
              {errors.map((error, i) => (
                <li key={i}>{error}</li>
              ))}
            </ul>
            <button className="slide-cards__errors-close" onClick={() => setErrors([])} type="button">
              ปิด
            </button>
          </div>
        ) : null}
        {dropping ? (
          <div className="slide-cards__drop-hint">
            <span>วางรูปเพื่อเพิ่มสไลด์</span>
          </div>
        ) : null}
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
              <DraggableSortableItem disabled={locked || Boolean(row.isLoading)} id={row.id} key={row.id}>
                {(sortable) => (
                  <SlideCard
                    busy={busy}
                    count={count}
                    hasError={errorPaths.some((errorPath) => errorPath.startsWith(`${path}.${index}.`))}
                    index={index}
                    isNew={row.id === newRowId}
                    mediaById={mediaById}
                    onAction={(action) => onAction(index, action)}
                    onPickImage={(source) => void changeImage(row.id, source)}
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
      {/* Outside `.slide-cards`: React would bubble drags over the (portalled) drawer to its drop handlers. */}
      {drawer}
    </>
  )
}
