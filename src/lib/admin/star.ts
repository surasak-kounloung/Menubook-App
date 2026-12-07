/**
 * The points of a regular five-pointed star for an SVG `<polygon>`: centre (`cx`, `cy`), outer radius `r`, its first
 * point at `angle` (radians; 0 points right, -π/2 points up in SVG). Corners alternate outer and inner, starting outer.
 */
export function starPoints(cx: number, cy: number, r: number, angle: number): string {
  const inner = (r * Math.cos((2 * Math.PI) / 5)) / Math.cos(Math.PI / 5)
  return Array.from({ length: 10 }, (_, k) => {
    const radius = k % 2 === 0 ? r : inner
    const a = angle + (k * Math.PI) / 5
    // Rounded, so the server and the browser print the same attribute.
    return `${+(cx + radius * Math.cos(a)).toFixed(3)},${+(cy + radius * Math.sin(a)).toFixed(3)}`
  }).join(' ')
}
