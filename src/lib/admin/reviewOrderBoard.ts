/** `ids` with the entry at `from` taken out and put back at `to` (0-based), as a drag or a menu move does. */
export function moveId(ids: number[], from: number, to: number): number[] {
  const next = [...ids]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** How many places hold another review than when the order was loaded: the "ย้ายแล้ว N รายการ" of the page. */
export function countMoved(loaded: number[], ids: number[]): number {
  return ids.reduce((count, id, i) => (id === loaded[i] ? count : count + 1), 0)
}
