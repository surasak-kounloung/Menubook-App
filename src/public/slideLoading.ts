/**
 * Staged loading of the slide images (spec 6.6): a slide page asks for at most three slide images before the reader
 * starts to move the slider, then for the slides near the one on screen.
 */

const wrap = (index: number, count: number): number => ((index % count) + count) % count

/** The slides whose image loads with the page: the first, its right neighbour, and the last (the loop shows it on the left). */
export function initialSlides(count: number): Set<number> {
  if (count === 0) return new Set()
  return new Set([0, 1 % count, count - 1])
}

/** The slides at most `reach` steps from `selected`, counted round the loop, from left to right, each slide once. */
export function slidesNear(selected: number, count: number, reach = 2): number[] {
  const near: number[] = []
  for (let step = -reach; step <= reach; step++) {
    const index = wrap(selected + step, count)
    if (!near.includes(index)) near.push(index)
  }
  return near
}
