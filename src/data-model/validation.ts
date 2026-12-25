/**
 * Validation layer for the data model.
 *
 * Design rules:
 * - Validators accept `unknown` (e.g. parsed JSON) and never mutate input.
 * - Invalid data is reported, never repaired, coerced, or defaulted.
 * - All detectable errors are collected (no bail-out on first error), each
 *   with a JSON-path-like location, a stable code, and an actionable message.
 * - Cross-references/revisions are only checked when their context is
 *   supplied, so each validator stays reusable on its own.
 *
 * Overlap rule (see alignment.ts): ordered, non-overlapping items; touching
 * and gaps allowed. Duration bounds are enforced only when an explicit
 * duration is known (`actualDurationMs` wins over the track's declared
 * `durationMs`); a duration is never inferred from alignment items.
 */
import {
  ALIGNMENT_SCHEMA_VERSION,
  type AlignmentGranularity,
  type AlignmentItem,
  type AudioAlignment,
} from "./alignment";
import {
  AUDIO_FORMATS,
  type AudioChapter,
  type AudioFormat,
  type AudioSource,
  type AudioTrack,
} from "./audio";
import {
  CONTENT_SCHEMA_VERSION,
  getBlockParagraphs,
  type Block,
  type EditorialDocument,
  type Paragraph,
  type RichTextRun,
  type Section,
} from "./content";
import {
  EXPERIENCE_SCHEMA_VERSION,
  type ContentReference,
  type ExperienceManifest,
} from "./experience";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type ValidationErrorCode =
  | "required"
  | "invalid_type"
  | "invalid_id"
  | "invalid_locale"
  | "invalid_schema_version"
  | "invalid_enum"
  | "invalid_revision"
  | "invalid_timestamp"
  | "invalid_interval"
  | "invalid_value"
  | "duplicate_id"
  | "broken_reference"
  | "revision_mismatch"
  | "out_of_order"
  | "overlap"
  | "exceeds_duration"
  | "unexpected_property";

export interface ValidationError {
  /** JSON-path-like location, e.g. "sections[0].blocks[1].paragraph.id". */
  path: string;
  code: ValidationErrorCode;
  message: string;
}

export type ValidationResult<T> =
  { ok: true; value: T } | { ok: false; errors: ValidationError[] };

export interface AlignmentContext {
  document: EditorialDocument;
  track: AudioTrack;
  /** Measured duration; overrides the track's declared `durationMs`. */
  actualDurationMs?: number;
}

export interface ExperienceBundle {
  manifest: ExperienceManifest;
  document: EditorialDocument;
  alignments: AudioAlignment[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const LOCALE_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

type Obj = Record<string, unknown>;

function isRecord(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(
  errors: ValidationError[],
  path: string,
  code: ValidationErrorCode,
  message: string,
): void {
  errors.push({ path, code, message });
}

function checkAllowedKeys(
  errors: ValidationError[],
  path: string,
  obj: Obj,
  allowed: readonly string[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      fail(
        errors,
        `${path}.${key}`,
        "unexpected_property",
        `Unexpected property "${key}". Allowed properties: ${allowed.join(", ")}.`,
      );
    }
  }
}

function asRecord(
  errors: ValidationError[],
  path: string,
  value: unknown,
): Obj | undefined {
  if (!isRecord(value)) {
    fail(errors, path, "invalid_type", "Expected an object.");
    return undefined;
  }
  return value;
}

function reqString(
  errors: ValidationError[],
  path: string,
  value: unknown,
): string | undefined {
  if (value === undefined) {
    fail(errors, path, "required", "Missing required property.");
    return undefined;
  }
  if (typeof value !== "string") {
    fail(errors, path, "invalid_type", "Expected a string.");
    return undefined;
  }
  return value;
}

/** Non-empty (after trimming) required string. */
function reqNonEmptyString(
  errors: ValidationError[],
  path: string,
  value: unknown,
): string | undefined {
  const str = reqString(errors, path, value);
  if (str === undefined) return undefined;
  if (str.trim().length === 0) {
    fail(errors, path, "invalid_value", "String must not be empty.");
    return undefined;
  }
  return str;
}

function optNonEmptyString(
  errors: ValidationError[],
  path: string,
  value: unknown,
): string | undefined {
  if (value === undefined) return undefined;
  return reqNonEmptyString(errors, path, value);
}

function reqId(
  errors: ValidationError[],
  path: string,
  value: unknown,
): string | undefined {
  const id = reqNonEmptyString(errors, path, value);
  if (id === undefined) return undefined;
  if (!ID_PATTERN.test(id)) {
    fail(
      errors,
      path,
      "invalid_id",
      `Invalid identifier "${id}". Use only letters, digits, "-" and "_", starting with a letter or digit.`,
    );
    return undefined;
  }
  return id;
}

function reqLocale(
  errors: ValidationError[],
  path: string,
  value: unknown,
): string | undefined {
  const locale = reqNonEmptyString(errors, path, value);
  if (locale === undefined) return undefined;
  if (!LOCALE_PATTERN.test(locale)) {
    fail(
      errors,
      path,
      "invalid_locale",
      `Invalid locale "${locale}". Expected a BCP 47 tag such as "it" or "it-IT".`,
    );
    return undefined;
  }
  return locale;
}

function reqPositiveInt(
  errors: ValidationError[],
  path: string,
  value: unknown,
  code: ValidationErrorCode,
  label: string,
): number | undefined {
  if (value === undefined) {
    fail(errors, path, "required", `Missing required ${label}.`);
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fail(
      errors,
      path,
      code,
      `Expected a positive integer ${label}, got ${String(value)}.`,
    );
    return undefined;
  }
  return value;
}

function optPositiveInt(
  errors: ValidationError[],
  path: string,
  value: unknown,
  code: ValidationErrorCode,
  label: string,
): number | undefined {
  if (value === undefined) return undefined;
  return reqPositiveInt(errors, path, value, code, label);
}

function reqTimestampMs(
  errors: ValidationError[],
  path: string,
  value: unknown,
): number | undefined {
  if (value === undefined) {
    fail(errors, path, "required", "Missing required timestamp.");
    return undefined;
  }
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0
  ) {
    fail(
      errors,
      path,
      "invalid_timestamp",
      `Expected a finite, non-negative integer millisecond timestamp, got ${String(value)}.`,
    );
    return undefined;
  }
  return value;
}

function reqArray(
  errors: ValidationError[],
  path: string,
  value: unknown,
): unknown[] | undefined {
  if (value === undefined) {
    fail(errors, path, "required", "Missing required array property.");
    return undefined;
  }
  if (!Array.isArray(value)) {
    fail(errors, path, "invalid_type", "Expected an array.");
    return undefined;
  }
  if (value.length === 0) {
    fail(errors, path, "invalid_value", "Array must not be empty.");
    return undefined;
  }
  return value;
}

function checkDuplicate(
  errors: ValidationError[],
  path: string,
  seen: Set<string>,
  id: string,
  scope: string,
): void {
  if (seen.has(id)) {
    fail(
      errors,
      path,
      "duplicate_id",
      `Duplicate identifier "${id}" in ${scope}.`,
    );
  } else {
    seen.add(id);
  }
}

function reqSchemaVersion(
  errors: ValidationError[],
  path: string,
  value: unknown,
  supported: number,
): void {
  if (value === undefined) {
    fail(errors, path, "required", "Missing required schemaVersion.");
    return;
  }
  if (value !== supported) {
    fail(
      errors,
      path,
      "invalid_schema_version",
      `Unsupported schemaVersion ${String(value)}. Supported: ${supported}.`,
    );
  }
}

function finish<T>(
  errors: ValidationError[],
  start: number,
  value: T | undefined,
): ValidationResult<T> {
  if (value !== undefined && errors.length === start) {
    return { ok: true, value };
  }
  return { ok: false, errors: [...errors] };
}

// ---------------------------------------------------------------------------
// Audio tracks
// ---------------------------------------------------------------------------

function parseAudioSource(
  errors: ValidationError[],
  path: string,
  value: unknown,
): AudioSource | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "src",
    "format",
    "mimeType",
    "bitrateKbps",
  ]);

  const src = reqNonEmptyString(errors, `${path}.src`, obj.src);
  let format: AudioFormat | undefined;
  if ((AUDIO_FORMATS as readonly string[]).includes(obj.format as string)) {
    format = obj.format as AudioFormat;
  } else {
    fail(
      errors,
      `${path}.format`,
      "invalid_enum",
      `Unsupported audio format ${String(obj.format)}. Supported: ${AUDIO_FORMATS.join(", ")}.`,
    );
  }
  const mimeType = optNonEmptyString(errors, `${path}.mimeType`, obj.mimeType);
  const bitrateKbps = optPositiveInt(
    errors,
    `${path}.bitrateKbps`,
    obj.bitrateKbps,
    "invalid_value",
    "bitrateKbps (positive integer)",
  );
  if (errors.length > start || src === undefined || format === undefined) {
    return undefined;
  }
  return {
    src,
    format,
    ...(mimeType !== undefined ? { mimeType } : {}),
    ...(bitrateKbps !== undefined ? { bitrateKbps } : {}),
  };
}

function parseAudioChapter(
  errors: ValidationError[],
  path: string,
  value: unknown,
  seen: Set<string>,
): AudioChapter | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, ["id", "title", "startMs", "endMs"]);

  const id = reqId(errors, `${path}.id`, obj.id);
  if (id !== undefined)
    checkDuplicate(errors, `${path}.id`, seen, id, "chapters");
  const title = optNonEmptyString(errors, `${path}.title`, obj.title);
  const startMs = reqTimestampMs(errors, `${path}.startMs`, obj.startMs);
  let endMs: number | undefined;
  if (obj.endMs !== undefined) {
    endMs = reqTimestampMs(errors, `${path}.endMs`, obj.endMs);
    if (startMs !== undefined && endMs !== undefined && endMs <= startMs) {
      fail(
        errors,
        `${path}.endMs`,
        "invalid_interval",
        `endMs (${endMs}) must be greater than startMs (${startMs}).`,
      );
    }
  }
  if (errors.length > start || id === undefined || startMs === undefined) {
    return undefined;
  }
  return {
    id,
    ...(title !== undefined ? { title } : {}),
    startMs,
    ...(endMs !== undefined ? { endMs } : {}),
  };
}

function parseAudioTrack(
  errors: ValidationError[],
  path: string,
  value: unknown,
): AudioTrack | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "id",
    "revision",
    "locale",
    "title",
    "sources",
    "durationMs",
    "chapters",
    "alignmentId",
  ]);

  const id = reqId(errors, `${path}.id`, obj.id);
  const revision = reqPositiveInt(
    errors,
    `${path}.revision`,
    obj.revision,
    "invalid_revision",
    "revision (positive integer)",
  );
  const locale = reqLocale(errors, `${path}.locale`, obj.locale);
  const title = optNonEmptyString(errors, `${path}.title`, obj.title);
  const durationMs = optPositiveInt(
    errors,
    `${path}.durationMs`,
    obj.durationMs,
    "invalid_timestamp",
    "durationMs (positive integer milliseconds)",
  );
  const alignmentId =
    obj.alignmentId === undefined
      ? undefined
      : reqId(errors, `${path}.alignmentId`, obj.alignmentId);

  const sourcesRaw = reqArray(errors, `${path}.sources`, obj.sources);
  const sources: AudioSource[] = [];
  if (sourcesRaw) {
    const seenSrc = new Set<string>();
    sourcesRaw.forEach((item, i) => {
      const parsed = parseAudioSource(errors, `${path}.sources[${i}]`, item);
      if (parsed) {
        if (seenSrc.has(parsed.src)) {
          fail(
            errors,
            `${path}.sources[${i}].src`,
            "duplicate_id",
            `Duplicate source "${parsed.src}" in track sources.`,
          );
        } else {
          seenSrc.add(parsed.src);
          sources.push(parsed);
        }
      }
    });
  }

  let chapters: AudioChapter[] | undefined;
  if (obj.chapters !== undefined) {
    const chaptersRaw = reqArray(errors, `${path}.chapters`, obj.chapters);
    if (chaptersRaw) {
      const seen = new Set<string>();
      chapters = [];
      chaptersRaw.forEach((item, i) => {
        const parsed = parseAudioChapter(
          errors,
          `${path}.chapters[${i}]`,
          item,
          seen,
        );
        if (parsed) chapters?.push(parsed);
      });
    }
  }

  if (
    errors.length > start ||
    id === undefined ||
    revision === undefined ||
    locale === undefined ||
    sources.length === 0
  ) {
    return undefined;
  }
  return {
    id,
    revision,
    locale,
    ...(title !== undefined ? { title } : {}),
    sources,
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(chapters !== undefined ? { chapters } : {}),
    ...(alignmentId !== undefined ? { alignmentId } : {}),
  };
}

export function validateAudioTrack(
  input: unknown,
): ValidationResult<AudioTrack> {
  const errors: ValidationError[] = [];
  return finish(errors, 0, parseAudioTrack(errors, "track", input));
}

// ---------------------------------------------------------------------------
// Editorial content
// ---------------------------------------------------------------------------

function parseRichTextRun(
  errors: ValidationError[],
  path: string,
  value: unknown,
): RichTextRun | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, ["text", "bold", "italic"]);

  const text = reqString(errors, `${path}.text`, obj.text);
  if (text !== undefined && text.length === 0) {
    fail(
      errors,
      `${path}.text`,
      "invalid_value",
      "Run text must not be empty.",
    );
  }
  let bold: boolean | undefined;
  if (obj.bold !== undefined) {
    if (typeof obj.bold === "boolean") bold = obj.bold;
    else fail(errors, `${path}.bold`, "invalid_type", "Expected a boolean.");
  }
  let italic: boolean | undefined;
  if (obj.italic !== undefined) {
    if (typeof obj.italic === "boolean") italic = obj.italic;
    else fail(errors, `${path}.italic`, "invalid_type", "Expected a boolean.");
  }
  if (errors.length > start || text === undefined) return undefined;
  return {
    text,
    ...(bold !== undefined ? { bold } : {}),
    ...(italic !== undefined ? { italic } : {}),
  };
}

function parseParagraph(
  errors: ValidationError[],
  path: string,
  value: unknown,
  seenParagraphIds: Set<string>,
): Paragraph | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, ["id", "runs"]);

  const id = reqId(errors, `${path}.id`, obj.id);
  if (id !== undefined) {
    checkDuplicate(
      errors,
      `${path}.id`,
      seenParagraphIds,
      id,
      "document paragraphs",
    );
  }
  const runsRaw = reqArray(errors, `${path}.runs`, obj.runs);
  const runs: RichTextRun[] = [];
  runsRaw?.forEach((item, i) => {
    const parsed = parseRichTextRun(errors, `${path}.runs[${i}]`, item);
    if (parsed) runs.push(parsed);
  });
  if (errors.length > start || id === undefined || runs.length === 0) {
    return undefined;
  }
  return { id, runs };
}

function parseBlock(
  errors: ValidationError[],
  path: string,
  value: unknown,
  seenBlockIds: Set<string>,
  seenParagraphIds: Set<string>,
): Block | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;

  const type = obj.type;
  if (type !== "paragraph" && type !== "quote" && type !== "prayer") {
    fail(
      errors,
      `${path}.type`,
      "invalid_enum",
      `Unsupported block type ${String(type)}. Supported: paragraph, quote, prayer.`,
    );
    return undefined;
  }
  checkAllowedKeys(
    errors,
    path,
    obj,
    type === "quote"
      ? ["type", "id", "paragraph", "attribution"]
      : type === "prayer"
        ? ["type", "id", "paragraphs"]
        : ["type", "id", "paragraph"],
  );

  const id = reqId(errors, `${path}.id`, obj.id);
  if (id !== undefined) {
    checkDuplicate(errors, `${path}.id`, seenBlockIds, id, "document blocks");
  }
  if (errors.length > start || id === undefined) return undefined;

  if (type === "prayer") {
    const raw = reqArray(errors, `${path}.paragraphs`, obj.paragraphs);
    const paragraphs: Paragraph[] = [];
    raw?.forEach((item, i) => {
      const parsed = parseParagraph(
        errors,
        `${path}.paragraphs[${i}]`,
        item,
        seenParagraphIds,
      );
      if (parsed) paragraphs.push(parsed);
    });
    if (errors.length > start || paragraphs.length === 0) return undefined;
    return { type, id, paragraphs };
  }

  const paragraph = parseParagraph(
    errors,
    `${path}.paragraph`,
    obj.paragraph,
    seenParagraphIds,
  );
  if (errors.length > start || !paragraph) return undefined;
  if (type === "quote") {
    const attribution = optNonEmptyString(
      errors,
      `${path}.attribution`,
      obj.attribution,
    );
    if (errors.length > start) return undefined;
    return {
      type,
      id,
      paragraph,
      ...(attribution !== undefined ? { attribution } : {}),
    };
  }
  return { type, id, paragraph };
}

function parseSection(
  errors: ValidationError[],
  path: string,
  value: unknown,
  seenSectionIds: Set<string>,
  seenBlockIds: Set<string>,
  seenParagraphIds: Set<string>,
): Section | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, ["id", "heading", "blocks"]);

  const id = reqId(errors, `${path}.id`, obj.id);
  if (id !== undefined) {
    checkDuplicate(
      errors,
      `${path}.id`,
      seenSectionIds,
      id,
      "document sections",
    );
  }
  const heading = optNonEmptyString(errors, `${path}.heading`, obj.heading);
  const blocksRaw = reqArray(errors, `${path}.blocks`, obj.blocks);
  const blocks: Block[] = [];
  blocksRaw?.forEach((item, i) => {
    const parsed = parseBlock(
      errors,
      `${path}.blocks[${i}]`,
      item,
      seenBlockIds,
      seenParagraphIds,
    );
    if (parsed) blocks.push(parsed);
  });
  if (errors.length > start || id === undefined || blocks.length === 0) {
    return undefined;
  }
  return { id, ...(heading !== undefined ? { heading } : {}), blocks };
}

function parseEditorialDocument(
  errors: ValidationError[],
  path: string,
  value: unknown,
): EditorialDocument | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "schemaVersion",
    "id",
    "revision",
    "title",
    "locale",
    "sections",
  ]);
  reqSchemaVersion(
    errors,
    `${path}.schemaVersion`,
    obj.schemaVersion,
    CONTENT_SCHEMA_VERSION,
  );
  const id = reqId(errors, `${path}.id`, obj.id);
  const revision = reqPositiveInt(
    errors,
    `${path}.revision`,
    obj.revision,
    "invalid_revision",
    "revision (positive integer)",
  );
  const title = reqNonEmptyString(errors, `${path}.title`, obj.title);
  const locale = reqLocale(errors, `${path}.locale`, obj.locale);

  const sectionsRaw = reqArray(errors, `${path}.sections`, obj.sections);
  const sections: Section[] = [];
  if (sectionsRaw) {
    const seenSectionIds = new Set<string>();
    const seenBlockIds = new Set<string>();
    const seenParagraphIds = new Set<string>();
    sectionsRaw.forEach((item, i) => {
      const parsed = parseSection(
        errors,
        `${path}.sections[${i}]`,
        item,
        seenSectionIds,
        seenBlockIds,
        seenParagraphIds,
      );
      if (parsed) sections.push(parsed);
    });
  }
  if (
    errors.length > start ||
    id === undefined ||
    revision === undefined ||
    title === undefined ||
    locale === undefined ||
    sections.length === 0
  ) {
    return undefined;
  }
  return {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    id,
    revision,
    title,
    locale,
    sections,
  };
}

export function validateEditorialDocument(
  input: unknown,
): ValidationResult<EditorialDocument> {
  const errors: ValidationError[] = [];
  return finish(errors, 0, parseEditorialDocument(errors, "document", input));
}

// ---------------------------------------------------------------------------
// Alignment
// ---------------------------------------------------------------------------

function collectParagraphIds(document: EditorialDocument): Set<string> {
  const ids = new Set<string>();
  for (const section of document.sections) {
    for (const block of section.blocks) {
      for (const paragraph of getBlockParagraphs(block)) {
        ids.add(paragraph.id);
      }
    }
  }
  return ids;
}

function parseAlignmentItem(
  errors: ValidationError[],
  path: string,
  value: unknown,
  seenItemIds: Set<string>,
  granularity: AlignmentGranularity | undefined,
): AlignmentItem | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "id",
    "paragraphId",
    "wordIndex",
    "startMs",
    "endMs",
  ]);

  const id = reqId(errors, `${path}.id`, obj.id);
  if (id !== undefined) {
    checkDuplicate(errors, `${path}.id`, seenItemIds, id, "alignment items");
  }
  const paragraphId = reqId(errors, `${path}.paragraphId`, obj.paragraphId);
  const startMs = reqTimestampMs(errors, `${path}.startMs`, obj.startMs);
  const endMs = reqTimestampMs(errors, `${path}.endMs`, obj.endMs);
  if (startMs !== undefined && endMs !== undefined && endMs <= startMs) {
    fail(
      errors,
      `${path}.endMs`,
      "invalid_interval",
      `endMs (${endMs}) must be greater than startMs (${startMs}).`,
    );
  }

  let wordIndex: number | undefined;
  if (granularity === "word") {
    if (obj.wordIndex === undefined) {
      fail(
        errors,
        `${path}.wordIndex`,
        "required",
        "wordIndex is required for word-granularity alignment items.",
      );
    } else if (
      typeof obj.wordIndex !== "number" ||
      !Number.isInteger(obj.wordIndex) ||
      obj.wordIndex < 0
    ) {
      fail(
        errors,
        `${path}.wordIndex`,
        "invalid_value",
        `wordIndex must be a non-negative integer, got ${String(obj.wordIndex)}.`,
      );
    } else {
      wordIndex = obj.wordIndex;
    }
  } else if (granularity === "segment" && obj.wordIndex !== undefined) {
    fail(
      errors,
      `${path}.wordIndex`,
      "invalid_value",
      "wordIndex is only allowed for word-granularity alignment items.",
    );
  }

  if (
    errors.length > start ||
    id === undefined ||
    paragraphId === undefined ||
    startMs === undefined ||
    endMs === undefined
  ) {
    return undefined;
  }
  return {
    id,
    paragraphId,
    ...(wordIndex !== undefined ? { wordIndex } : {}),
    startMs,
    endMs,
  };
}

function parseAlignment(
  errors: ValidationError[],
  path: string,
  value: unknown,
  context: AlignmentContext,
): AudioAlignment | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "schemaVersion",
    "id",
    "trackId",
    "trackRevision",
    "contentId",
    "contentRevision",
    "granularity",
    "items",
  ]);
  reqSchemaVersion(
    errors,
    `${path}.schemaVersion`,
    obj.schemaVersion,
    ALIGNMENT_SCHEMA_VERSION,
  );

  const id = reqId(errors, `${path}.id`, obj.id);
  const trackId = reqId(errors, `${path}.trackId`, obj.trackId);
  const contentId = reqId(errors, `${path}.contentId`, obj.contentId);
  const trackRevision = reqPositiveInt(
    errors,
    `${path}.trackRevision`,
    obj.trackRevision,
    "invalid_revision",
    "trackRevision (positive integer)",
  );
  const contentRevision = reqPositiveInt(
    errors,
    `${path}.contentRevision`,
    obj.contentRevision,
    "invalid_revision",
    "contentRevision (positive integer)",
  );

  let granularity: AlignmentGranularity | undefined;
  if (obj.granularity === "segment" || obj.granularity === "word") {
    granularity = obj.granularity;
  } else {
    fail(
      errors,
      `${path}.granularity`,
      "invalid_enum",
      `Unsupported granularity ${String(obj.granularity)}. Supported: segment, word.`,
    );
  }

  // Cross-references and revision binding.
  if (trackId !== undefined && trackId !== context.track.id) {
    fail(
      errors,
      `${path}.trackId`,
      "broken_reference",
      `Alignment references unknown track "${trackId}". Expected "${context.track.id}".`,
    );
  }
  if (contentId !== undefined && contentId !== context.document.id) {
    fail(
      errors,
      `${path}.contentId`,
      "broken_reference",
      `Alignment references unknown content "${contentId}". Expected "${context.document.id}".`,
    );
  }
  if (trackRevision !== undefined && trackRevision !== context.track.revision) {
    fail(
      errors,
      `${path}.trackRevision`,
      "revision_mismatch",
      `trackRevision (${trackRevision}) does not match track revision (${context.track.revision}).`,
    );
  }
  if (
    contentRevision !== undefined &&
    contentRevision !== context.document.revision
  ) {
    fail(
      errors,
      `${path}.contentRevision`,
      "revision_mismatch",
      `contentRevision (${contentRevision}) does not match content revision (${context.document.revision}).`,
    );
  }

  // Duration bound: only when explicitly known, never inferred from items.
  let knownDurationMs = context.track.durationMs;
  if (context.actualDurationMs !== undefined) {
    if (
      !Number.isInteger(context.actualDurationMs) ||
      context.actualDurationMs < 1
    ) {
      fail(
        errors,
        path,
        "invalid_timestamp",
        `actualDurationMs must be a positive integer, got ${String(context.actualDurationMs)}.`,
      );
    } else {
      knownDurationMs = context.actualDurationMs;
    }
  }

  const itemsRaw = reqArray(errors, `${path}.items`, obj.items);
  const items: AlignmentItem[] = [];
  if (itemsRaw) {
    const seenItemIds = new Set<string>();
    const paragraphIds = collectParagraphIds(context.document);
    itemsRaw.forEach((item, i) => {
      const itemPath = `${path}.items[${i}]`;
      const parsed = parseAlignmentItem(
        errors,
        itemPath,
        item,
        seenItemIds,
        granularity,
      );
      if (parsed && !paragraphIds.has(parsed.paragraphId)) {
        fail(
          errors,
          `${itemPath}.paragraphId`,
          "broken_reference",
          `Unknown paragraph "${parsed.paragraphId}" in content "${context.document.id}".`,
        );
      }
      if (parsed) items.push(parsed);
    });

    // Chronological order and non-overlap (touching/gaps allowed).
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1];
      const curr = items[i];
      if (curr.startMs < prev.startMs) {
        fail(
          errors,
          `${path}.items[${i}].startMs`,
          "out_of_order",
          `Item "${curr.id}" starts at ${curr.startMs}ms, before previous item "${prev.id}" (${prev.startMs}ms). Items must be chronologically ordered.`,
        );
      } else if (curr.startMs < prev.endMs) {
        fail(
          errors,
          `${path}.items[${i}].startMs`,
          "overlap",
          `Item "${curr.id}" (${curr.startMs}ms) overlaps previous item "${prev.id}" ending at ${prev.endMs}ms.`,
        );
      }
    }
    if (knownDurationMs !== undefined) {
      items.forEach((item, i) => {
        if (item.endMs > knownDurationMs) {
          fail(
            errors,
            `${path}.items[${i}].endMs`,
            "exceeds_duration",
            `Item "${item.id}" ends at ${item.endMs}ms, beyond the known duration ${knownDurationMs}ms.`,
          );
        }
      });
    }
  }

  if (
    errors.length > start ||
    id === undefined ||
    trackId === undefined ||
    contentId === undefined ||
    trackRevision === undefined ||
    contentRevision === undefined ||
    granularity === undefined ||
    items.length === 0
  ) {
    return undefined;
  }
  return {
    schemaVersion: ALIGNMENT_SCHEMA_VERSION,
    id,
    trackId,
    trackRevision,
    contentId,
    contentRevision,
    granularity,
    items,
  };
}

export function validateAudioAlignment(
  input: unknown,
  context: AlignmentContext,
): ValidationResult<AudioAlignment> {
  const errors: ValidationError[] = [];
  return finish(errors, 0, parseAlignment(errors, "alignment", input, context));
}

// ---------------------------------------------------------------------------
// Experience manifest & bundle
// ---------------------------------------------------------------------------

function parseContentReference(
  errors: ValidationError[],
  path: string,
  value: unknown,
): ContentReference | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, ["documentId", "revision"]);
  const documentId = reqId(errors, `${path}.documentId`, obj.documentId);
  const revision = reqPositiveInt(
    errors,
    `${path}.revision`,
    obj.revision,
    "invalid_revision",
    "revision (positive integer)",
  );
  if (
    errors.length > start ||
    documentId === undefined ||
    revision === undefined
  ) {
    return undefined;
  }
  return { documentId, revision };
}

function parseExperienceManifest(
  errors: ValidationError[],
  path: string,
  value: unknown,
): ExperienceManifest | undefined {
  const start = errors.length;
  const obj = asRecord(errors, path, value);
  if (!obj) return undefined;
  checkAllowedKeys(errors, path, obj, [
    "schemaVersion",
    "id",
    "title",
    "locale",
    "content",
    "audioTracks",
    "defaultAudioTrackId",
  ]);
  reqSchemaVersion(
    errors,
    `${path}.schemaVersion`,
    obj.schemaVersion,
    EXPERIENCE_SCHEMA_VERSION,
  );
  const id = reqId(errors, `${path}.id`, obj.id);
  const title = reqNonEmptyString(errors, `${path}.title`, obj.title);
  const locale = reqLocale(errors, `${path}.locale`, obj.locale);
  const content = parseContentReference(errors, `${path}.content`, obj.content);
  const defaultAudioTrackId = reqId(
    errors,
    `${path}.defaultAudioTrackId`,
    obj.defaultAudioTrackId,
  );

  const tracksRaw = reqArray(errors, `${path}.audioTracks`, obj.audioTracks);
  const audioTracks: AudioTrack[] = [];
  if (tracksRaw) {
    const seenTrackIds = new Set<string>();
    tracksRaw.forEach((item, i) => {
      const parsed = parseAudioTrack(errors, `${path}.audioTracks[${i}]`, item);
      if (parsed) {
        checkDuplicate(
          errors,
          `${path}.audioTracks[${i}].id`,
          seenTrackIds,
          parsed.id,
          "audio tracks",
        );
        audioTracks.push(parsed);
      }
    });
    if (
      defaultAudioTrackId !== undefined &&
      audioTracks.length > 0 &&
      !seenTrackIds.has(defaultAudioTrackId)
    ) {
      fail(
        errors,
        `${path}.defaultAudioTrackId`,
        "broken_reference",
        `Default audio track "${defaultAudioTrackId}" is not one of the available tracks.`,
      );
    }
  }

  if (
    errors.length > start ||
    id === undefined ||
    title === undefined ||
    locale === undefined ||
    content === undefined ||
    defaultAudioTrackId === undefined ||
    audioTracks.length === 0
  ) {
    return undefined;
  }
  return {
    schemaVersion: EXPERIENCE_SCHEMA_VERSION,
    id,
    title,
    locale,
    content,
    audioTracks,
    defaultAudioTrackId,
  };
}

export function validateExperienceManifest(
  input: unknown,
): ValidationResult<ExperienceManifest> {
  const errors: ValidationError[] = [];
  return finish(errors, 0, parseExperienceManifest(errors, "manifest", input));
}

/**
 * Validates a full experience: manifest + document + alignments.
 * Cross-checks content/track IDs and revisions, paragraph references,
 * alignment uniqueness, and that every alignment is referenced by the
 * track it belongs to (`track.alignmentId`).
 */
export function validateExperienceBundle(input: {
  manifest: unknown;
  document: unknown;
  alignments?: unknown;
}): ValidationResult<ExperienceBundle> {
  const errors: ValidationError[] = [];

  const manifest = parseExperienceManifest(errors, "manifest", input.manifest);
  const document = parseEditorialDocument(errors, "document", input.document);

  if (manifest && document) {
    if (manifest.content.documentId !== document.id) {
      fail(
        errors,
        "manifest.content.documentId",
        "broken_reference",
        `Manifest references unknown document "${manifest.content.documentId}". Expected "${document.id}".`,
      );
    }
    if (manifest.content.revision !== document.revision) {
      fail(
        errors,
        "manifest.content.revision",
        "revision_mismatch",
        `Manifest content revision (${manifest.content.revision}) does not match document revision (${document.revision}).`,
      );
    }
  }

  const alignments: AudioAlignment[] = [];
  if (input.alignments !== undefined) {
    if (!Array.isArray(input.alignments)) {
      fail(
        errors,
        "alignments",
        "invalid_type",
        "Expected an array of alignment documents.",
      );
    } else if (input.alignments.length === 0) {
      fail(
        errors,
        "alignments",
        "invalid_value",
        "Array must not be empty when provided.",
      );
    } else if (manifest && document) {
      const seenAlignmentIds = new Set<string>();
      input.alignments.forEach((item, i) => {
        const path = `alignments[${i}]`;
        if (!isRecord(item) || typeof item.trackId !== "string") {
          fail(
            errors,
            path,
            "invalid_type",
            "Expected an alignment object with a trackId.",
          );
          return;
        }
        const track = manifest.audioTracks.find((t) => t.id === item.trackId);
        if (!track) {
          fail(
            errors,
            `${path}.trackId`,
            "broken_reference",
            `Alignment references track "${String(item.trackId)}" which is not in the manifest.`,
          );
          return;
        }
        const parsed = parseAlignment(errors, path, item, { document, track });
        if (parsed) {
          checkDuplicate(
            errors,
            `${path}.id`,
            seenAlignmentIds,
            parsed.id,
            "alignments",
          );
          if (track.alignmentId !== parsed.id) {
            fail(
              errors,
              `${path}.id`,
              "broken_reference",
              `Track "${track.id}" does not reference this alignment (alignmentId is ${String(track.alignmentId)}).`,
            );
          } else {
            alignments.push(parsed);
          }
        }
      });
    }
  }

  if (errors.length > 0 || !manifest || !document) {
    return { ok: false, errors };
  }
  return { ok: true, value: { manifest, document, alignments } };
}
