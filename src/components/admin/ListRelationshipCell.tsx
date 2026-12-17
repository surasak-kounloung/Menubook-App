'use client'

import { getTranslation } from '@payloadcms/translations'
import { RenderDefaultCell, Thumbnail, useConfig, useListRelationships, useTranslation } from '@payloadcms/ui'
import { formatDocTitle } from '@payloadcms/ui/shared'
import type { ClientCollectionConfig, DefaultCellComponentProps, RelationshipFieldClient, UploadFieldClient } from 'payload'
import { getBestFitFromSizes, isImage } from 'payload/shared'
import React, { useEffect } from 'react'

import { relationshipsToRequest, SHOWN_RELATIONSHIPS, shownValues, type KnownDocuments } from '@/lib/admin/listRelationshipCells'

type Props = DefaultCellComponentProps<RelationshipFieldClient | UploadFieldClient>
type LoadedDocument = Record<string, unknown> & { id: number | string }

/** An uploaded file as Payload's list shows it: a small thumbnail and its name. */
function FilePreview({ collection, doc, title }: { collection: ClientCollectionConfig; doc: LoadedDocument; title: string }): React.JSX.Element {
  const url = typeof doc.url === 'string' ? doc.url : undefined
  const thumbnailURL = typeof doc.thumbnailURL === 'string' ? doc.thumbnailURL : undefined
  const fileSrc = isImage(typeof doc.mimeType === 'string' ? doc.mimeType : '')
    ? // Like Payload's file cell, which passes the url even when a document has none.
      getBestFitFromSizes({ sizes: doc.sizes as never, thumbnailURL, url: url as string, width: typeof doc.width === 'number' ? doc.width : undefined })
    : thumbnailURL
  return (
    <div className="file">
      <Thumbnail
        className="file__thumbnail"
        collectionSlug={collection.slug}
        doc={{ ...doc, filename: title }}
        fileSrc={fileSrc}
        size="small"
        uploadConfig={collection.upload}
      />
      <span className="file__filename">{title}</span>
    </div>
  )
}

/**
 * The list cell of a relationship or upload column: the related documents, asked for as soon as the row is there (see
 * `LIST_RELATIONSHIP_CELL`). Payload's own default cell still wraps it, so the first column keeps its link to the
 * document, or picks the document inside a "choose" drawer.
 */
export function ListRelationshipCell(props: Props): React.JSX.Element {
  const { cellData, field } = props
  const { config, getEntityConfig } = useConfig()
  const { i18n, t } = useTranslation()
  const { documents, getRelationships } = useListRelationships()
  const known = documents as KnownDocuments
  const values = shownValues(cellData, field.relationTo)

  // On mount, and whenever the list's documents change: ask for any of this row's that nobody has asked for yet.
  useEffect(() => {
    const missing = relationshipsToRequest(shownValues(cellData, field.relationTo), known)
    if (missing.length > 0) getRelationships(missing)
  }, [cellData, field.relationTo, known, getRelationships])

  const items = values.map(({ relationTo, value }, index) => {
    const doc = known[relationTo]?.[value]
    const collection = getEntityConfig({ collectionSlug: relationTo }) as ClientCollectionConfig | undefined
    let content: React.ReactNode
    if (doc === false || !collection) content = `${t('general:untitled')} - ID: ${value}`
    else if (!doc) content = `${t('general:loading')}...`
    else {
      const title = formatDocTitle({
        collectionConfig: collection,
        data: doc as LoadedDocument,
        dateFormat: config.admin.dateFormat,
        fallback: `${t('general:untitled')} - ID: ${value}`,
        i18n,
      })
      const previewAllowed = field.type === 'upload' && ((field as UploadFieldClient).displayPreview ?? collection.upload?.displayPreview ?? true)
      content = previewAllowed ? <FilePreview collection={collection} doc={doc as LoadedDocument} title={title} /> : title
    }
    return (
      <React.Fragment key={`${relationTo}:${value}`}>
        {content}
        {index < values.length - 1 && ', '}
      </React.Fragment>
    )
  })

  const more = Array.isArray(cellData) && cellData.length > SHOWN_RELATIONSHIPS ? cellData.length - SHOWN_RELATIONSHIPS : 0
  const shown = (
    <div className="relationship-cell">
      {items}
      {more > 0 && t('fields:itemsAndMore', { count: more, items: '' })}
      {values.length === 0 && t('general:noLabel', { label: getTranslation(field.label || '', i18n) })}
    </div>
  )

  // A React element as the cell data is shown as it is, inside the link or button the column would have anyway.
  return <RenderDefaultCell clientProps={{ ...props, cellData: shown }} columnIndex={props.columnIndex ?? 0} isLinkedColumn={props.link === true} />
}
