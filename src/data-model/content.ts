/**
 * Editorial content model.
 *
 * Data-only, JSON-serializable structures. This module must never import
 * React or any UI code: the same data has to be renderable by any
 * presentation layer and usable during SSR.
 *
 * Hierarchy: EditorialDocument -> Section -> Block -> Paragraph -> RichTextRun
 */

export const CONTENT_SCHEMA_VERSION = 1 as const;
export type ContentSchemaVersion = typeof CONTENT_SCHEMA_VERSION;

/** Stable identifier. Validated by the validation layer (see validation.ts). */
export type DocumentId = string;
export type SectionId = string;
export type BlockId = string;
export type ParagraphId = string;

/** BCP 47 language tag, e.g. "it" or "it-IT". Validated, not branded. */
export type Locale = string;

/**
 * A run of inline text with optional marks. Plain text only: line breaks
 * inside a run are represented as "\n" in `text`, never as markup.
 */
export interface RichTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export interface Paragraph {
  id: ParagraphId;
  runs: RichTextRun[];
}

/**
 * Block variants are a discriminated union on `type`. Only variants justified
 * by the legacy editorial structure are defined now; adding a variant is an
 * additive change that does not break existing data.
 */
export interface ParagraphBlock {
  type: "paragraph";
  id: BlockId;
  paragraph: Paragraph;
}

export interface QuoteBlock {
  type: "quote";
  id: BlockId;
  paragraph: Paragraph;
  attribution?: string;
}

export interface PrayerBlock {
  type: "prayer";
  id: BlockId;
  paragraphs: Paragraph[];
}

export type Block = ParagraphBlock | QuoteBlock | PrayerBlock;

export interface Section {
  id: SectionId;
  heading?: string;
  blocks: Block[];
}

export interface EditorialDocument {
  schemaVersion: ContentSchemaVersion;
  id: DocumentId;
  /** Positive integer, bumped whenever the editorial text changes. */
  revision: number;
  title: string;
  locale: Locale;
  sections: Section[];
}

/** Paragraphs owned by a block, in reading order. */
export function getBlockParagraphs(block: Block): Paragraph[] {
  return block.type === "prayer" ? block.paragraphs : [block.paragraph];
}
