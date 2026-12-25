/**
 * Alignment (synchronization) model.
 *
 * Completely separate from editorial content and audio metadata: alignment
 * data references both by stable ID + revision, so either side can change
 * independently and mismatches are detected by validation instead of
 * silently desynchronizing.
 *
 * Overlap rule (explicit): items are chronologically ordered and must not
 * overlap. `item[i].startMs >= item[i-1].endMs` is required; touching
 * intervals (equality) are allowed, gaps are allowed (silence or unaligned
 * passages), overlaps are validation errors.
 *
 * The last item's `endMs` is NOT the audio duration: duration bounds are
 * only enforced when a duration is explicitly known (see validation.ts).
 */

export const ALIGNMENT_SCHEMA_VERSION = 1 as const;
export type AlignmentSchemaVersion = typeof ALIGNMENT_SCHEMA_VERSION;

export type AlignmentId = string;
export type AlignmentItemId = string;

/**
 * "segment": one item per editorial paragraph (initial implementation).
 * "word": one item per word; `wordIndex` is then required on every item.
 */
export type AlignmentGranularity = "segment" | "word";

export interface AlignmentItem {
  id: AlignmentItemId;
  /** Paragraph (segment granularity) or paragraph containing the word. */
  paragraphId: string;
  /**
   * Zero-based index of the word within the paragraph's concatenated runs.
   * Required for "word" granularity, forbidden for "segment".
   */
  wordIndex?: number;
  startMs: number;
  endMs: number;
}

export interface AudioAlignment {
  schemaVersion: AlignmentSchemaVersion;
  id: AlignmentId;
  trackId: string;
  trackRevision: number;
  contentId: string;
  contentRevision: number;
  granularity: AlignmentGranularity;
  items: AlignmentItem[];
}
