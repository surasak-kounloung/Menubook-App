'use client'

import { useRowLabel } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import type { Media } from '@/payload-types'

type SlideRow = { image?: number | string | Media | null; visible?: boolean | null }

type Loaded = { id: number | string; media: Media | null }

/** Row label for the `slides` array: thumbnail, file name and a "hidden" marker. */
export function SlideRowLabel(): React.JSX.Element {
  const { data, rowNumber } = useRowLabel<SlideRow>()
  const image = data?.image
  const populated = image && typeof image === 'object' ? image : null
  const imageId = image && typeof image === 'object' ? image.id : image
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (populated || imageId === undefined || imageId === null || imageId === '') return
    const controller = new AbortController()
    fetch(`/api/media/${imageId}?depth=0`, { signal: controller.signal, credentials: 'include' })
      .then((response) => (response.ok ? (response.json() as Promise<Media>) : null))
      .then((media) => setLoaded({ id: imageId, media }))
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ id: imageId, media: null })
      })
    return () => controller.abort()
  }, [populated, imageId])

  const fallback = `สไลด์ ${(rowNumber ?? 0) + 1}`
  const hidden = data?.visible === false
  const hasImage = imageId !== undefined && imageId !== null && imageId !== ''
  const media = populated ?? (loaded && loaded.id === imageId ? loaded.media : null)
  const isLoading = hasImage && !populated && loaded?.id !== imageId

  if (!hasImage || (!isLoading && !media?.filename)) {
    return <span>{fallback}{hidden ? ' · ซ่อน' : ''}</span>
  }
  if (isLoading) return <span>กำลังโหลด…</span>

  const thumb = media?.sizes?.thumb?.url ?? media?.url
  return (
    <span style={{ alignItems: 'center', display: 'inline-flex', gap: 8 }}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- an admin thumbnail served by Payload, not a public page image
        <img alt="" src={thumb} style={{ height: 48, width: 'auto' }} />
      ) : null}
      <span>{media?.filename}</span>
      {hidden ? <strong>ซ่อน</strong> : null}
    </span>
  )
}
