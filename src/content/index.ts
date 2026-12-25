/**
 * Validated 2026 experience entry point.
 *
 * Editorial content and manifest must be structurally valid; alignment data
 * is optional and is downgraded to `null` when absent or invalid, so the
 * reader remains usable without synchronization.
 */
import {
  validateAudioAlignment,
  validateExperienceBundle,
  type AudioAlignment,
  type AudioTrack,
  type EditorialDocument,
  type ExperienceManifest,
  type ValidationError,
} from "../data-model";
import alignmentJson from "./presepe-2026.alignment.json";
import documentJson from "./presepe-2026.document.json";
import experienceJson from "./presepe-2026.experience.json";

export interface ReaderExperience {
  manifest: ExperienceManifest;
  document: EditorialDocument;
  /** Default audio track from the manifest. */
  track: AudioTrack;
  /** Valid alignment bound to `track` and `document`, or null if unavailable. */
  alignment: AudioAlignment | null;
}

function formatErrors(errors: readonly ValidationError[]): string {
  return errors.map((error) => `${error.path}: ${error.message}`).join("; ");
}

export function buildReaderExperience(input: {
  manifest: unknown;
  document: unknown;
  alignment?: unknown;
}): ReaderExperience {
  const bundle = validateExperienceBundle({
    manifest: input.manifest,
    document: input.document,
  });
  if (!bundle.ok) {
    throw new Error(
      `Invalid 2026 experience data: ${formatErrors(bundle.errors)}`,
    );
  }
  const { manifest, document } = bundle.value;
  const track = manifest.audioTracks.find(
    (candidate) => candidate.id === manifest.defaultAudioTrackId,
  );
  if (!track) {
    throw new Error("Experience manifest has no default audio track.");
  }

  let alignment: AudioAlignment | null = null;
  if (track.alignmentId && input.alignment !== undefined) {
    const result = validateAudioAlignment(input.alignment, {
      document,
      track,
    });
    if (result.ok && result.value.id === track.alignmentId) {
      alignment = result.value;
    }
  }

  return { manifest, document, track, alignment };
}

export const presepe2026Experience: ReaderExperience = buildReaderExperience({
  manifest: experienceJson,
  document: documentJson,
  alignment: alignmentJson,
});
