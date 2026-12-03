/**
 * Something of the legacy site that was not imported. `what` is one of 'slide', 'banner', 'menu-button',
 * 'nav-item', 'hotspot', 'review', 'popup-image', 'position-image', 'background', 'site-image';
 * `where` is the URL path of the legacy page in its language (e.g. `/cn/`, `/picolaser/en/`);
 * `reason` names the legacy href or the missing file, so a person can find it.
 */
export type Skipped = { what: string; where: string; reason: string }

/** Collects what an import run skipped, in the order it happened. */
export class Collector {
  readonly skipped: Skipped[] = []

  skip(what: Skipped['what'], where: string, reason: string): void {
    this.skipped.push({ what, where, reason })
  }
}
