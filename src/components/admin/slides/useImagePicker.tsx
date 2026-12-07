'use client'

import { useListDrawer } from '@payloadcms/ui'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { ACCEPTED_TYPES, checkUploadFile } from '@/lib/admin/slideCards'

import { MenuButton } from './SlideCardMenu'

type Id = number | string

/** Where the images of a slide come from: picked in the media library, or files from the computer. */
export type ImageSource = { from: 'library' } | { from: 'files'; files: File[] }

/**
 * Picks images for slides: from the media library in Payload's list drawer, or by uploading files to it. Uploaded
 * files are in the library at once, as with Payload's own upload field; nothing else is stored until the page is saved.
 * `drawer` must be rendered for `pickFromLibrary` to work.
 */
export function useImagePicker(): {
  pickFromLibrary: (opts: { multiple: boolean }) => Promise<Id[]>
  uploadFiles: (files: File[]) => Promise<{ ids: Id[]; errors: string[] }>
  uploading: { done: number; total: number } | null
  drawer: React.ReactNode
} {
  const [ListDrawer, , { closeDrawer, isDrawerOpen, openDrawer }] = useListDrawer({
    collectionSlugs: ['media'],
    uploads: true,
  })
  // The open drawer's answer, given once: the ids chosen, or none.
  const pending = useRef<((ids: Id[]) => void) | null>(null)
  const [multiple, setMultiple] = useState(false)
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)

  const finish = useCallback((ids: Id[]) => {
    const resolve = pending.current
    pending.current = null
    resolve?.(ids)
  }, [])

  // Closed without a choice (its close button, Escape): nothing was picked.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !isDrawerOpen) finish([])
    wasOpen.current = isDrawerOpen
  }, [finish, isDrawerOpen])

  const pickFromLibrary = useCallback(
    ({ multiple: many }: { multiple: boolean }) =>
      new Promise<Id[]>((resolve) => {
        finish([])
        pending.current = resolve
        setMultiple(many)
        openDrawer()
      }),
    [finish, openDrawer],
  )

  const choose = useCallback(
    (ids: Id[]) => {
      finish(ids)
      closeDrawer()
    },
    [closeDrawer, finish],
  )

  const uploadFiles = useCallback(async (files: File[]) => {
    const ids: Id[] = []
    const errors: string[] = []
    const total = files.filter((file) => checkUploadFile(file) === null).length
    let done = 0
    if (total > 0) setUploading({ done, total })
    // One file at a time, so the slides come in the order of the files; a failure does not stop the others.
    for (const file of files) {
      const refused = checkUploadFile(file)
      if (refused) {
        errors.push(refused)
        continue
      }
      try {
        const body = new FormData()
        body.append('file', file)
        body.append('_payload', JSON.stringify({ alt: '' }))
        const response = await fetch('/api/media', { method: 'POST', body, credentials: 'include' })
        if (response.ok) ids.push(((await response.json()) as { doc: { id: Id } }).doc.id)
        else errors.push(`${file.name}: อัปโหลดไม่สำเร็จ (${response.status})`)
      } catch {
        errors.push(`${file.name}: อัปโหลดไม่สำเร็จ (เชื่อมต่อเซิร์ฟเวอร์ไม่ได้)`)
      }
      setUploading({ done: ++done, total })
    }
    setUploading(null)
    return { ids, errors }
  }, [])

  const drawer = (
    <ListDrawer
      enableRowSelections={multiple}
      // Payload reports the ticked rows in the order they were ticked.
      onBulkSelect={(selected) => choose([...selected].filter(([, ticked]) => ticked).map(([id]) => id))}
      onSelect={({ doc }) => choose([doc.id as Id])}
    />
  )

  return { pickFromLibrary, uploadFiles, uploading, drawer }
}

type ImageSourceButtonProps = {
  /** Class of the button. */
  className: string
  /** The button's text, which also names its menu. */
  label: string
  disabled: boolean
  /** Several images at once (adding slides) or one (changing a slide's image). */
  multiple: boolean
  horizontalAlign?: 'center' | 'left' | 'right'
  onPick: (source: ImageSource) => void
}

/**
 * A button whose menu offers "เลือกจากคลังรูป" and "อัปโหลดจากเครื่อง"; the second opens the computer's file chooser,
 * limited to the image types the media library takes.
 */
export function ImageSourceButton({
  className,
  label,
  disabled,
  multiple,
  horizontalAlign,
  onPick,
}: ImageSourceButtonProps): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const library = { key: 'library', label: 'เลือกจากคลังรูป', onSelect: () => onPick({ from: 'library' }) }
  const upload = { key: 'upload', label: 'อัปโหลดจากเครื่อง', onSelect: () => input.current?.click() }

  return (
    <>
      <MenuButton
        className={className}
        disabled={disabled}
        horizontalAlign={horizontalAlign}
        items={multiple ? [upload, library] : [library, upload]}
        menuLabel={label}
      >
        {label}
      </MenuButton>
      <input
        accept={ACCEPTED_TYPES.join(',')}
        hidden
        multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Cleared, so choosing the same file again is a change too.
          event.target.value = ''
          if (files.length > 0) onPick({ from: 'files', files })
        }}
        ref={input}
        type="file"
      />
    </>
  )
}
