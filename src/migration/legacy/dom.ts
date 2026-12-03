import { CommentNode, HTMLElement, type Node, parse, TextNode } from 'node-html-parser'

/** Parses a page and keeps its comments: the legacy site hides content by commenting it out. */
export function parseDocument(html: string): HTMLElement {
  return parse(html, { comment: true })
}

/**
 * Elements matching `selector` inside the comments that are direct children of `scope`, in file order.
 * `indexAmongSiblings` counts the earlier children of `scope` matching `selector`, shown or commented.
 */
export function commentedElements(
  scope: HTMLElement,
  selector: string,
): Array<{ element: HTMLElement; indexAmongSiblings: number }> {
  const found: Array<{ element: HTMLElement; indexAmongSiblings: number }> = []
  let index = 0
  for (const node of scope.childNodes) {
    if (node instanceof HTMLElement) {
      if (node.matches(selector)) index++
    } else if (node instanceof CommentNode) {
      for (const element of parseDocument(node.rawText).children) {
        if (element.matches(selector)) found.push({ element, indexAmongSiblings: index++ })
      }
    }
  }
  return found
}

/** The visible text of `el`, without comments, trimmed and with runs of whitespace collapsed to one space. */
export function text(el: HTMLElement | null): string {
  return el ? visibleText(el).replace(/\s+/g, ' ').trim() : ''
}

function visibleText(node: Node): string {
  if (node instanceof TextNode) return node.text
  if (node instanceof HTMLElement) return node.childNodes.map(visibleText).join('')
  return ''
}
