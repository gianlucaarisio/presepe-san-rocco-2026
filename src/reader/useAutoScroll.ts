import { useCallback, useEffect, useRef, useState } from "react";
import { PLAYBACK_BAR_ID, paragraphElementId } from "./domIds";
import {
  computeReadingBounds,
  computeScrollTarget,
  isManualScrollKey,
  resolveScrollBehavior,
  shouldAutoScroll,
} from "./scrollLogic";

const IGNORE_SMOOTH_SCROLL_MS = 1500;
const IGNORE_INSTANT_SCROLL_MS = 250;

export interface UseAutoScrollOptions {
  activeParagraphId: string | null;
  isPlaying: boolean;
  /** False when no usable alignment exists, so there is nothing to follow. */
  enabled: boolean;
}

export interface AutoScrollController {
  /** Manual reading scroll temporarily suspended automatic following. */
  suspended: boolean;
  /** The user is currently adjusting the player's seek slider. */
  scrubbing: boolean;
  /** Clear suspension without moving the page (used before explicit seeks). */
  clearSuspension: () => void;
  /** Clear suspension and, when paused, bring the active paragraph back. */
  resumeAutoScroll: () => void;
  /** Scroll a specific paragraph into view (explicit user navigation). */
  revealParagraph: (paragraphId: string) => void;
  setScrubbing: (scrubbing: boolean) => void;
}

function now(): number {
  return typeof performance !== "undefined" && "now" in performance
    ? performance.now()
    : Date.now();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Keeps the active paragraph visible while audio plays, using the shared
 * playback position supplied by the caller. Manual wheel/touch/keyboard/
 * scrollbar scrolling suspends following; it resumes through explicit
 * navigation, seeking, playback start or the "resume" control. Programmatic
 * scrolls are ignored by the manual-scroll detector so the reader never
 * fights itself. SSR-safe: all DOM access happens inside effects/handlers.
 */
export function useAutoScroll({
  activeParagraphId,
  isPlaying,
  enabled,
}: UseAutoScrollOptions): AutoScrollController {
  const [suspended, setSuspended] = useState(false);
  const [scrubbing, setScrubbingState] = useState(false);

  const ignoreScrollUntilRef = useRef(0);
  const suspendedRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const activeIdRef = useRef(activeParagraphId);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    activeIdRef.current = activeParagraphId;
    enabledRef.current = enabled;
  }, [isPlaying, activeParagraphId, enabled]);

  const scrollToParagraph = useCallback((paragraphId: string): boolean => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return false;
    }
    const element = document.getElementById(paragraphElementId(paragraphId));
    if (!element) return false;

    const rect = element.getBoundingClientRect();
    const player = document.getElementById(PLAYBACK_BAR_ID);
    const playerTop = player ? player.getBoundingClientRect().top : null;
    const viewportHeight = window.innerHeight;
    const bounds = computeReadingBounds(viewportHeight, playerTop);
    const scrollHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body?.scrollHeight ?? 0,
    );
    const target = computeScrollTarget({
      rectTop: rect.top,
      rectHeight: rect.height,
      scrollY: window.scrollY,
      scrollHeight,
      viewportHeight,
      bounds,
    });
    if (target === null) return false;

    const behavior = resolveScrollBehavior(prefersReducedMotion());
    ignoreScrollUntilRef.current =
      now() +
      (behavior === "smooth"
        ? IGNORE_SMOOTH_SCROLL_MS
        : IGNORE_INSTANT_SCROLL_MS);
    window.scrollTo({ top: target, behavior });
    return true;
  }, []);

  const clearSuspension = useCallback(() => {
    suspendedRef.current = false;
    setSuspended(false);
  }, []);

  const setScrubbing = useCallback((value: boolean) => {
    setScrubbingState(value);
  }, []);

  const resumeAutoScroll = useCallback(() => {
    clearSuspension();
    if (!isPlayingRef.current && enabledRef.current) {
      const activeId = activeIdRef.current;
      if (activeId !== null) scrollToParagraph(activeId);
    }
  }, [clearSuspension, scrollToParagraph]);

  const revealParagraph = useCallback(
    (paragraphId: string) => {
      scrollToParagraph(paragraphId);
    },
    [scrollToParagraph],
  );

  const markManualScroll = useCallback(() => {
    if (!enabledRef.current || !isPlayingRef.current) return;
    if (suspendedRef.current) return;
    suspendedRef.current = true;
    setSuspended(true);
  }, []);

  // Detect manual reading scroll: wheel, touch drag, keyboard scroll keys and
  // any scroll not explained by our own programmatic scrolling (scrollbar).
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const isInsidePlayer = (target: EventTarget | null): boolean => {
      if (!(target instanceof Node)) return false;
      const player = document.getElementById(PLAYBACK_BAR_ID);
      return player !== null && player.contains(target);
    };

    const onWheel = (event: WheelEvent) => {
      if (isInsidePlayer(event.target)) return;
      markManualScroll();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (isInsidePlayer(event.target)) return;
      markManualScroll();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // No player blanket-exclusion here: isManualScrollKey already ignores
      // keys consumed by the seek slider / Space on player buttons, while
      // PageUp/PageDown/arrows aimed at player buttons scroll the page and
      // must suspend following like any other manual scroll.
      if (!isManualScrollKey(event.key, event.target, event)) return;
      markManualScroll();
    };
    const onScroll = () => {
      if (now() < ignoreScrollUntilRef.current) return;
      markManualScroll();
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, [markManualScroll]);

  // Follow the active paragraph only while playing, aligned and not held
  // back by manual scrolling or an in-progress seek-slider drag.
  useEffect(() => {
    if (activeParagraphId === null) return;
    if (
      !shouldAutoScroll({
        enabled,
        activeParagraphId,
        isPlaying,
        suspended,
        scrubbing,
      })
    ) {
      return;
    }
    scrollToParagraph(activeParagraphId);
  }, [
    activeParagraphId,
    enabled,
    isPlaying,
    scrubbing,
    scrollToParagraph,
    suspended,
  ]);

  return {
    suspended,
    scrubbing,
    clearSuspension,
    resumeAutoScroll,
    revealParagraph,
    setScrubbing,
  };
}
