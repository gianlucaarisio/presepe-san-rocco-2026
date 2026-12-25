/**
 * Maps a playback position to the active editorial paragraph using validated
 * segment alignment data. Pure function: no React, no audio state.
 *
 * Interval semantics: each alignment item covers the half-open range
 * [startMs, endMs). Therefore:
 * - at exactly startMs the item is active (inclusive start);
 * - at exactly endMs it is no longer active (exclusive end): a touching next
 *   item starting at that instant takes over, otherwise the position is in a
 *   gap and nothing is active;
 * - before the first item, inside gaps, after the last end and at audio end
 *   (position >= last endMs) nothing is active;
 * - invalid/missing alignment or a non-finite/negative position -> null.
 *
 * Items must be chronologically ordered and non-overlapping (guaranteed by
 * the Step 1 validation layer); this function does not re-sort or repair.
 */
import type { AlignmentItem } from "../data-model/alignment";

export function resolveActiveParagraphId(
  items: readonly AlignmentItem[] | null | undefined,
  timeMs: number,
): string | null {
  if (!items || items.length === 0) return null;
  if (!Number.isFinite(timeMs) || timeMs < 0) return null;

  // Last item whose startMs <= timeMs.
  let low = 0;
  let high = items.length - 1;
  let candidate = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (items[mid].startMs <= timeMs) {
      candidate = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (candidate < 0) return null;

  const item = items[candidate];
  return timeMs < item.endMs ? item.paragraphId : null;
}
