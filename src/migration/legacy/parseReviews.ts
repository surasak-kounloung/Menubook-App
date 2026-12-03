import type { HTMLElement } from 'node-html-parser'

import { commentedElements, parseDocument, text } from './dom'
import type { LegacyFilterGroup, LegacyReviewItem, LegacyReviews } from './types'

const ITEM = '.review-beforeafter-item'

export function parseReviews(html: string): LegacyReviews {
  const doc = parseDocument(html)
  return {
    heading: text(doc.querySelector('.review-beforeafter-title')),
    clearLabel: text(doc.querySelector('#btn-clear')),
    submitLabel: text(doc.querySelector('#btn-filter')),
    groups: groupsOf(doc),
    items: itemsOf(doc),
  }
}

/** Each filter label is followed by its list of options. */
function groupsOf(doc: HTMLElement): LegacyFilterGroup[] {
  const groups: LegacyFilterGroup[] = []
  let label: string | null = null
  for (const el of doc.querySelectorAll('label.review-beforeafter-filter-label, .review-beforeafter-filter-list')) {
    if (el.tagName === 'LABEL') {
      label = text(el)
      continue
    }
    if (label === null) continue
    groups.push({
      label,
      twoColumn: el.classList.contains('two-column'),
      options: el.querySelectorAll('.review-beforeafter-filter-item').map((item) => ({
        code: (item.querySelector('input')?.getAttribute('value') ?? '').trim().replace(/^\./, ''),
        label: text(item.querySelector('span')),
      })),
    })
    label = null
  }
  return groups
}

/** Items in file order; items commented out stay in their place with `visible: false`. */
function itemsOf(doc: HTMLElement): LegacyReviewItem[] {
  const list = doc.querySelector('.review-beforeafter-list')
  if (!list) return []
  const items = list.querySelectorAll(`:scope > ${ITEM}`).map((item) => itemOf(item, true))
  for (const { element, indexAmongSiblings } of commentedElements(list, ITEM)) {
    items.splice(indexAmongSiblings, 0, itemOf(element, false))
  }
  return items
}

function itemOf(item: HTMLElement, visible: boolean): LegacyReviewItem {
  const img = item.querySelector('.review-beforeafter-item-img img')
  return {
    classes: item.classList.value.filter((c) => c !== 'review-beforeafter-item'),
    cardImage: img?.getAttribute('src')?.trim() ?? '',
    alt: img?.getAttribute('alt')?.trim() ?? '',
    tags: item.querySelectorAll('.review-beforeafter-item-tag-item').map((tag) => text(tag)),
    popupImage: item.querySelector('.review-beforeafter-btn')?.getAttribute('data-popup')?.trim() ?? '',
    visible,
  }
}
