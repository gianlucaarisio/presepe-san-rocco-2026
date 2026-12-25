/**
 * Pure helpers for paragraph-level navigation built on alignment data.
 *
 * They never invent timings: every seek target comes from an alignment item's
 * `startMs`. Missing/invalid alignment yields empty targets and `null` seek
 * targets, so unaligned paragraphs stay readable but non-interactive.
 */
import type { AlignmentItem } from "../data-model/alignment";

export interface AlignedParagraphTarget {
  paragraphId: string;
  startMs: number;
  endMs: number;
}

export interface ParagraphNavigation {
  previous: AlignedParagraphTarget | null;
  next: AlignedParagraphTarget | null;
}

function isValidItem(item: AlignmentItem): boolean {
  return (
    typeof item.paragraphId === "string" &&
    item.paragraphId.length > 0 &&
    Number.isFinite(item.startMs) &&
    Number.isFinite(item.endMs) &&
    item.startMs >= 0 &&
    item.endMs > item.startMs
  );
}

/**
 * Unique aligned paragraphs in the chronological order of the alignment
 * items (which validation guarantees to be sorted and non-overlapping).
 * For duplicate items of the same paragraph (e.g. word granularity), the
 * first chronological item wins, so seeking lands on its earliest start.
 */
export function getAlignedParagraphs(
  items: readonly AlignmentItem[] | null | undefined,
): AlignedParagraphTarget[] {
  if (!items || items.length === 0) return [];
  const targets: AlignedParagraphTarget[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!isValidItem(item)) continue;
    if (seen.has(item.paragraphId)) continue;
    seen.add(item.paragraphId);
    targets.push({
      paragraphId: item.paragraphId,
      startMs: item.startMs,
      endMs: item.endMs,
    });
  }
  return targets;
}

/** Start time (ms) for a paragraph, or null when it has no valid alignment. */
export function getParagraphSeekTargetMs(
  items: readonly AlignmentItem[] | null | undefined,
  paragraphId: string,
): number | null {
  const target = getAlignedParagraphs(items).find(
    (candidate) => candidate.paragraphId === paragraphId,
  );
  return target ? target.startMs : null;
}

/** Lookup table used by the reader to wire click/keyboard-to-seek per paragraph. */
export function buildParagraphStartTimes(
  items: readonly AlignmentItem[] | null | undefined,
): ReadonlyMap<string, number> {
  const starts = new Map<string, number>();
  for (const target of getAlignedParagraphs(items)) {
    starts.set(target.paragraphId, target.startMs);
  }
  return starts;
}

/**
 * Previous/next aligned paragraph relative to the current active paragraph.
 * When no paragraph is active (alignment gap, before the first item, after
 * the last item / at audio end), neighbours are resolved from the playback
 * position: previous = last item starting before the position, next = first
 * item starting after it. At the end this makes "previous" land on the final
 * paragraph, and before the first item "next" lands on the first paragraph.
 */
export function getParagraphNavigation(
  targets: readonly AlignedParagraphTarget[],
  activeParagraphId: string | null,
  timeMs: number,
): ParagraphNavigation {
  if (targets.length === 0) return { previous: null, next: null };

  if (activeParagraphId !== null) {
    const index = targets.findIndex(
      (target) => target.paragraphId === activeParagraphId,
    );
    if (index !== -1) {
      return {
        previous: targets[index - 1] ?? null,
        next: targets[index + 1] ?? null,
      };
    }
  }

  if (!Number.isFinite(timeMs)) return { previous: null, next: null };

  let previous: AlignedParagraphTarget | null = null;
  let next: AlignedParagraphTarget | null = null;
  for (const target of targets) {
    // Inclusive: a target starting exactly at the position counts as the
    // most recent one (mirrors the active-interval start semantics), so it
    // is never skipped as "next" when no paragraph is reported active.
    if (target.startMs <= timeMs) {
      previous = target;
    } else {
      next = target;
      break;
    }
  }
  return { previous, next };
}
