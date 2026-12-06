type Box = { x: number; y: number; width: number; height: number }
type HotspotStyle = { left: string; top: string; width: string; height: string }

/** The legacy CSS uses the px value from 1200px up and px / 12 in vw below, which `min()` gives in one rule. */
const length = (px: number): string => `min(${px}px, ${Math.round((px / 12) * 10_000) / 10_000}vw)`

/** Places an image link on its slide the way the legacy CSS placed it (spots are drawn on a 1200px-wide slide). */
export function hotspotStyle(box: Box): HotspotStyle {
  return {
    left: length(box.x),
    top: length(box.y),
    width: length(box.width),
    height: length(box.height),
  }
}
