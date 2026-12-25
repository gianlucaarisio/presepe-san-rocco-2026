/**
 * Pure geometry and input policy for reader auto-scrolling.
 *
 * The reading area excludes a top margin and the fixed bottom player, so an
 * "active" paragraph is only considered visible when it is fully inside the
 * band the user can actually read. Keeping this logic pure makes the scroll
 * behaviour testable without a DOM.
 */

export const READING_EDGE_MARGIN_PX = 16;
const MIN_READING_AREA_PX = 120;
const VISIBILITY_TOLERANCE_PX = 1;
const MIN_SCROLL_DELTA_PX = 1;

export interface RectLike {
  top: number;
  bottom: number;
}

export interface ReadingBounds {
  top: number;
  bottom: number;
}

export type ReaderScrollBehavior = "auto" | "smooth";

/**
 * Visible reading band: below the top margin and above the player dock (or
 * the viewport bottom when the player is absent). Keeps a minimum usable
 * height on short viewports without ever exceeding the viewport itself.
 */
export function computeReadingBounds(
  viewportHeight: number,
  playerTop?: number | null,
): ReadingBounds {
  const height = Number.isFinite(viewportHeight)
    ? Math.max(0, viewportHeight)
    : 0;
  const top = Math.min(READING_EDGE_MARGIN_PX, height);
  const viewportBottom = Math.max(0, height - READING_EDGE_MARGIN_PX);
  const boundedBottom =
    typeof playerTop === "number" && Number.isFinite(playerTop)
      ? Math.min(viewportBottom, playerTop - READING_EDGE_MARGIN_PX)
      : viewportBottom;
  return {
    top,
    bottom: Math.min(
      height,
      Math.max(top + MIN_READING_AREA_PX, boundedBottom),
    ),
  };
}

export function isParagraphWithinBounds(
  rect: RectLike,
  bounds: ReadingBounds,
): boolean {
  return (
    rect.top >= bounds.top - VISIBILITY_TOLERANCE_PX &&
    rect.bottom <= bounds.bottom + VISIBILITY_TOLERANCE_PX
  );
}

export interface ScrollTargetInput {
  /** Paragraph top in viewport coordinates (getBoundingClientRect().top). */
  rectTop: number;
  rectHeight: number;
  scrollY: number;
  scrollHeight: number;
  viewportHeight: number;
  bounds: ReadingBounds;
}

/**
 * Returns the window scrollTop needed to bring the paragraph comfortably
 * into the reading band, or null when it is already fully visible / has
 * nowhere to scroll. Taller-than-screen paragraphs align to the top of the
 * band instead of being centered. Result is clamped to the document.
 */
export function computeScrollTarget(input: ScrollTargetInput): number | null {
  const { rectTop, rectHeight, scrollY, scrollHeight, viewportHeight, bounds } =
    input;
  const height = Math.max(0, rectHeight);
  if (
    isParagraphWithinBounds({ top: rectTop, bottom: rectTop + height }, bounds)
  ) {
    return null;
  }

  const boundsHeight = Math.max(0, bounds.bottom - bounds.top);
  const desiredTop =
    height < boundsHeight
      ? bounds.top + (boundsHeight - height) / 2
      : bounds.top;
  const rawTarget = scrollY + rectTop - desiredTop;
  const maxScroll = Math.max(
    0,
    Math.max(0, scrollHeight) - Math.max(0, viewportHeight),
  );
  const target = Math.round(Math.min(maxScroll, Math.max(0, rawTarget)));
  return Math.abs(target - scrollY) < MIN_SCROLL_DELTA_PX ? null : target;
}

export function resolveScrollBehavior(
  reducedMotion: boolean,
): ReaderScrollBehavior {
  return reducedMotion ? "auto" : "smooth";
}

export interface AutoScrollConditions {
  /** False when no usable alignment exists at all. */
  enabled: boolean;
  activeParagraphId: string | null;
  isPlaying: boolean;
  /** Temporarily suspended by manual reading. */
  suspended: boolean;
  /** User is dragging/adjusting the player seek slider. */
  scrubbing: boolean;
}

/** Playback-follow policy: only scroll while actually playing and following. */
export function shouldAutoScroll(conditions: AutoScrollConditions): boolean {
  return (
    conditions.enabled &&
    conditions.activeParagraphId !== null &&
    conditions.isPlaying &&
    !conditions.suspended &&
    !conditions.scrubbing
  );
}

const MANUAL_SCROLL_KEYS = new Set([
  " ",
  "Spacebar",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/**
 * Controls that consume scroll-related keys for their own editing/adjusting
 * (e.g. arrows change a slider's value, move a text caret): keys aimed at
 * them are never page-scroll intent.
 */
const FORM_CONTROL_SELECTOR =
  'input, select, textarea, [contenteditable="true"], [role="slider"], [role="textbox"], [role="range"]';

/**
 * Activatable controls: only Space is consumed by them (it activates the
 * control instead of scrolling). Other scroll keys (arrows, PageUp/PageDown,
 * Home, End) pressed while e.g. a paragraph button is focused still scroll
 * the page by default, so they DO count as manual reading scroll — otherwise
 * auto-scroll would fight a keyboard reader who tabbed to a paragraph.
 */
const ACTIVATABLE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="link"]';

export interface KeyModifiers {
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

interface ClosestLike {
  closest(selector: string): unknown;
}

function hasClosest(target: unknown): target is ClosestLike {
  return (
    typeof target === "object" &&
    target !== null &&
    "closest" in target &&
    typeof (target as { closest?: unknown }).closest === "function"
  );
}

/**
 * Keyboard-driven page scroll intent. Keys pressed on form controls/sliders
 * are ignored (arrows adjust them), and Space on an activatable control is
 * ignored (it activates the control instead of scrolling), so e.g. Space on
 * the play button or arrows on the seek slider never count as manual reading
 * scroll. Scroll keys on other activatable controls (paragraph buttons,
 * play/mute) DO count: the browser scrolls the page for them by default.
 */
export function isManualScrollKey(
  key: string,
  target: unknown,
  modifiers: KeyModifiers = {},
): boolean {
  if (modifiers.ctrlKey || modifiers.metaKey || modifiers.altKey) return false;
  if (!MANUAL_SCROLL_KEYS.has(key)) return false;
  if (hasClosest(target)) {
    if (target.closest(FORM_CONTROL_SELECTOR) !== null) return false;
    if (
      (key === " " || key === "Spacebar") &&
      target.closest(ACTIVATABLE_SELECTOR) !== null
    ) {
      return false;
    }
  }
  return true;
}
