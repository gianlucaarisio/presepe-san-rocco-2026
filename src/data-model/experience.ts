/**
 * Experience manifest: the top-level aggregate referencing one editorial
 * document and its available audio tracks.
 *
 * Editorial content and alignment documents are referenced, not embedded,
 * so they can live in separate JSON files and be versioned independently.
 * Audio tracks are embedded as metadata (small, and they must be validated
 * together with the default-track reference).
 */
import type { AudioTrack, AudioTrackId } from "./audio";
import type { DocumentId } from "./content";

export const EXPERIENCE_SCHEMA_VERSION = 1 as const;
export type ExperienceSchemaVersion = typeof EXPERIENCE_SCHEMA_VERSION;

export type ExperienceId = string;

export interface ContentReference {
  documentId: DocumentId;
  revision: number;
}

export interface ExperienceManifest {
  schemaVersion: ExperienceSchemaVersion;
  id: ExperienceId;
  title: string;
  locale: string;
  content: ContentReference;
  audioTracks: AudioTrack[];
  /** Must reference an entry of `audioTracks`. */
  defaultAudioTrackId: AudioTrackId;
}
