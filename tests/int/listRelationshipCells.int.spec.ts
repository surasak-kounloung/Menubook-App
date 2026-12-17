import type { CollectionConfig, Field } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  LIST_RELATIONSHIP_CELL,
  relationshipsToRequest,
  shownValues,
  withListRelationshipCells,
} from '@/lib/admin/listRelationshipCells'
import config from '@/payload.config'

describe('shownValues', () => {
  it('turns one id into its document', () => expect(shownValues(7, 'media')).toEqual([{ relationTo: 'media', value: 7 }]))
  it('keeps only the first three of many, like Payload', () =>
    expect(shownValues([1, 2, 3, 4], 'review-categories')).toEqual([
      { relationTo: 'review-categories', value: 1 },
      { relationTo: 'review-categories', value: 2 },
      { relationTo: 'review-categories', value: 3 },
    ]))
  it('keeps the collection of each value of a field that points at several collections', () =>
    expect(shownValues([{ relationTo: 'books', value: 2 }, { relationTo: 'slide-pages', value: '9' }], ['books', 'slide-pages'])).toEqual([
      { relationTo: 'books', value: 2 },
      { relationTo: 'slide-pages', value: '9' },
    ]))
  it('reads the id of a document that came populated', () =>
    expect(shownValues({ id: 5, name: 'main' }, 'books')).toEqual([{ relationTo: 'books', value: 5 }]))
  it('shows nothing for an empty field', () => {
    for (const empty of [null, undefined, '', []]) expect(shownValues(empty, 'books'), String(empty)).toEqual([])
  })
})

describe('relationshipsToRequest', () => {
  const values = [
    { relationTo: 'media', value: 1 },
    { relationTo: 'media', value: 2 },
    { relationTo: 'books', value: 3 },
  ]
  it('asks for every document the list knows nothing about', () => expect(relationshipsToRequest(values, {})).toEqual(values))
  it('does not ask again for one that is loading, loaded or missing', () =>
    expect(relationshipsToRequest(values, { media: { 1: null, 2: { id: 2 } }, books: { 3: false } })).toEqual([]))
  it('asks only for the ones still unknown', () =>
    expect(relationshipsToRequest(values, { media: { 1: { id: 1 } } })).toEqual([values[1], values[2]]))
})

const cellOf = (field: Field | undefined) => (field as { admin?: { components?: { Cell?: unknown } } } | undefined)?.admin?.components?.Cell

describe('withListRelationshipCells', () => {
  const collection: CollectionConfig = {
    slug: 'things',
    fields: [
      { name: 'book', type: 'relationship', relationTo: 'books' },
      { name: 'image', type: 'upload', relationTo: 'media' },
      { name: 'own', type: 'relationship', relationTo: 'books', admin: { components: { Cell: '/somewhere#Mine' } } },
      { name: 'title', type: 'text' },
      { type: 'row', fields: [{ name: 'inRow', type: 'upload', relationTo: 'media' }] },
      { type: 'collapsible', label: 'x', fields: [{ name: 'inCollapsible', type: 'relationship', relationTo: 'books' }] },
      { name: 'group', type: 'group', fields: [{ name: 'inGroup', type: 'relationship', relationTo: 'books', hasMany: true }] },
      { type: 'tabs', tabs: [{ label: 'a', fields: [{ name: 'inTab', type: 'upload', relationTo: 'media' }] }] },
      { name: 'items', type: 'array', fields: [{ name: 'inArray', type: 'upload', relationTo: 'media' }] },
    ],
  }
  const [result] = withListRelationshipCells([collection])
  const field = (name: string): Field | undefined => {
    const walk = (fields: Field[]): Field | undefined => {
      for (const f of fields) {
        if ('name' in f && f.name === name) return f
        const nested =
          'fields' in f && f.type !== 'array' ? walk(f.fields) : f.type === 'tabs' ? walk(f.tabs.flatMap((tab) => tab.fields)) : undefined
        if (nested) return nested
      }
      return undefined
    }
    return walk(result.fields)
  }

  it('gives every relationship and upload column the cell', () => {
    for (const name of ['book', 'image', 'inRow', 'inCollapsible', 'inGroup', 'inTab']) expect(cellOf(field(name)), name).toBe(LIST_RELATIONSHIP_CELL)
  })
  it('keeps a cell a field already has', () => expect(cellOf(field('own'))).toBe('/somewhere#Mine'))
  it('leaves other fields and the fields inside an array (never a column) alone', () => {
    expect(cellOf(field('title'))).toBeUndefined()
    const items = result.fields.find((f) => 'name' in f && f.name === 'items') as { fields: Field[] }
    expect(cellOf(items.fields[0])).toBeUndefined()
  })
  it('does not change the collection it was given', () => expect(cellOf(collection.fields[0])).toBeUndefined())
})

describe('the back office lists', () => {
  it('show related documents with the cell that always loads them', async () => {
    const collections = (await config).collections
    const fieldOf = (slug: string, name: string) => collections.find((c) => c.slug === slug)?.fields.find((f) => 'name' in f && f.name === name)
    for (const [slug, name] of [
      ['reviews', 'cardImage'],
      ['reviews', 'categories'],
      ['reviews', 'book'],
      ['review-categories', 'book'],
      ['slide-pages', 'book'],
      ['position-pages', 'image'],
    ]) {
      expect(cellOf(fieldOf(slug, name)), `${slug}.${name}`).toBe(LIST_RELATIONSHIP_CELL)
    }
    // A group's fields are columns too (home.background of a book).
    const home = fieldOf('books', 'home') as { fields: Field[] }
    expect(cellOf(home.fields.find((f) => 'name' in f && f.name === 'background'))).toBe(LIST_RELATIONSHIP_CELL)
    // The languages column keeps its own cell.
    expect(cellOf(fieldOf('reviews', 'showIn'))).toBe('/components/admin/ShowInCell#ShowInCell')
  })
})
