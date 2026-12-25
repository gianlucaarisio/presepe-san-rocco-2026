/**
 * Audio track model.
 *
 * Format-independent metadata only: no assumption is made that every format
 * offers identical browser capabilities (seek accuracy, metadata loading,
 * streaming). Playback concerns stay out of this module.
 *
 * Times use absolute integer milliseconds (`durationMs`, `startMs`, `endMs`),
 * consistent with the alignment model.
 */
import type { AlignmentId } from "./alignment";
import type { Locale } from "./content";

export type AudioTrackId = string;
export type AudioChapterId = string;

/** Container formats the player may be offered. Extend additively. */
export const AUDIO_FORMATS = [
  "m4a",
  "m4b",
  "mp3",
  "aac",
  "ogg",
  "wav",
  "flac",
  "webm",
] as const;
export type AudioFormat = (typeof AUDIO_FORMATS)[number];

export interface AudioSource {
  /** URL or path to the media file, served as a static asset. */
  src: string;
  format: AudioFormat;
  mimeType?: string;
  bitrateKbps?: number;
}

export interface AudioChapter {
  id: AudioChapterId;
  title?: string;
  startMs: number;
  endMs?: number;
}

export interface AudioTrack {
  id: AudioTrackId;
  /** Positive integer, bumped whenever the audio file is replaced. */
  revision: number;
  locale: Locale;
  title?: string;
  /** At least one source; order expresses fallback preference. */
  sources: AudioSource[];
  /**
   * Declared duration in integer milliseconds, when known from the
   * production pipeline. Optional: it must never be inferred from
   * alignment/transcript timestamps.
   */
  durationMs?: number;
  chapters?: AudioChapter[];
  /** Reference to the alignment document describing this track, if any. */
  alignmentId?: AlignmentId;
}
