import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeReadingBounds,
  computeScrollTarget,
  isManualScrollKey,
  isParagraphWithinBounds,
  resolveScrollBehavior,
  shouldAutoScroll,
  type AutoScrollConditions,
  type ReadingBounds,
} from "./scrollLogic.ts";

const bounds: ReadingBounds = { top: 16, bottom: 604 };

describe("computeReadingBounds", () => {
  it("stops above the fixed player dock", () => {
    assert.deepEqual(computeReadingBounds(800, 620), { top: 16, bottom: 604 });
  });

  it("uses the viewport bottom when the player is absent", () => {
    assert.deepEqual(computeReadingBounds(800, null), { top: 16, bottom: 784 });
    assert.deepEqual(computeReadingBounds(800), { top: 16, bottom: 784 });
  });

  it("keeps a usable band on short viewports without exceeding them", () => {
    assert.deepEqual(computeReadingBounds(200, 60), { top: 16, bottom: 136 });
    assert.deepEqual(computeReadingBounds(100, 60), { top: 16, bottom: 100 });
  });
});

describe("isParagraphWithinBounds", () => {
  it("requires the paragraph to be fully inside the reading band", () => {
    assert.equal(
      isParagraphWithinBounds({ top: 16, bottom: 604 }, bounds),
      true,
    );
    assert.equal(
      isParagraphWithinBounds({ top: 15, bottom: 605 }, bounds),
      true,
    );
    assert.equal(
      isParagraphWithinBounds({ top: 0, bottom: 200 }, bounds),
      false,
    );
    assert.equal(
      isParagraphWithinBounds({ top: 400, bottom: 650 }, bounds),
      false,
    );
  });
});

describe("computeScrollTarget", () => {
  const base = {
    scrollY: 500,
    scrollHeight: 3000,
    viewportHeight: 800,
    bounds,
  };

  it("does not scroll when the paragraph is already fully visible", () => {
    assert.equal(
      computeScrollTarget({ ...base, rectTop: 200, rectHeight: 100 }),
      null,
    );
  });

  it("centers a paragraph hidden below the player dock", () => {
    // desired top = 16 + (588 - 80) / 2 = 270
    assert.equal(
      computeScrollTarget({ ...base, rectTop: 620, rectHeight: 80 }),
      850,
    );
  });

  it("brings a paragraph hidden above the reading band back into view", () => {
    assert.equal(
      computeScrollTarget({ ...base, rectTop: -100, rectHeight: 80 }),
      130,
    );
  });

  it("aligns taller-than-screen paragraphs to the top of the band", () => {
    assert.equal(
      computeScrollTarget({ ...base, rectTop: 700, rectHeight: 900 }),
      1184,
    );
  });

  it("clamps to the document scroll range", () => {
    assert.equal(
      computeScrollTarget({
        ...base,
        scrollY: 100,
        rectTop: -500,
        rectHeight: 100,
      }),
      0,
    );
    assert.equal(
      computeScrollTarget({
        ...base,
        scrollY: 100,
        scrollHeight: 1000,
        viewportHeight: 800,
        rectTop: 1000,
        rectHeight: 100,
      }),
      200,
    );
  });

  it("returns null when no scroll change is possible", () => {
    assert.equal(
      computeScrollTarget({
        ...base,
        scrollY: 0,
        rectTop: -100,
        rectHeight: 100,
      }),
      null,
    );
  });
});

describe("resolveScrollBehavior", () => {
  it("uses smooth scrolling unless reduced motion is requested", () => {
    assert.equal(resolveScrollBehavior(false), "smooth");
    assert.equal(resolveScrollBehavior(true), "auto");
  });
});

describe("shouldAutoScroll", () => {
  const following: AutoScrollConditions = {
    enabled: true,
    activeParagraphId: "p-2",
    isPlaying: true,
    suspended: false,
    scrubbing: false,
  };

  it("follows only while playing, aligned, not suspended and not scrubbing", () => {
    assert.equal(shouldAutoScroll(following), true);
    assert.equal(shouldAutoScroll({ ...following, enabled: false }), false);
    assert.equal(
      shouldAutoScroll({ ...following, activeParagraphId: null }),
      false,
    );
    assert.equal(shouldAutoScroll({ ...following, isPlaying: false }), false);
    assert.equal(shouldAutoScroll({ ...following, suspended: true }), false);
    assert.equal(shouldAutoScroll({ ...following, scrubbing: true }), false);
  });
});

describe("isManualScrollKey", () => {
  const nonInteractive = { closest: () => null };
  const buttonLike = {
    closest: (selector: string) =>
      selector.includes("button") ? { tagName: "BUTTON" } : null,
  };
  const sliderLike = {
    closest: (selector: string) =>
      selector.includes('[role="slider"]') || selector.includes("input")
        ? { tagName: "INPUT" }
        : null,
  };

  it("detects scroll keys on the page", () => {
    for (const key of [
      " ",
      "ArrowDown",
      "ArrowUp",
      "PageDown",
      "Home",
      "End",
    ]) {
      assert.equal(isManualScrollKey(key, nonInteractive), true, key);
    }
    assert.equal(isManualScrollKey("PageDown", null), true);
  });

  it("ignores non-scroll keys and browser shortcuts", () => {
    assert.equal(isManualScrollKey("a", nonInteractive), false);
    assert.equal(isManualScrollKey("Enter", nonInteractive), false);
    assert.equal(isManualScrollKey("Tab", nonInteractive), false);
    assert.equal(
      isManualScrollKey("PageDown", nonInteractive, { ctrlKey: true }),
      false,
    );
    assert.equal(
      isManualScrollKey(" ", nonInteractive, { metaKey: true }),
      false,
    );
  });

  it("ignores Space on buttons but treats other scroll keys there as manual scroll", () => {
    // Space activates a focused button instead of scrolling.
    assert.equal(isManualScrollKey(" ", buttonLike), false);
    assert.equal(isManualScrollKey("Spacebar", buttonLike), false);
    // Arrows/Page keys on a focused (paragraph/player) button still scroll
    // the page by default: they are manual reading scroll, otherwise
    // auto-scroll would fight a keyboard reader focused on a paragraph.
    assert.equal(isManualScrollKey("ArrowDown", buttonLike), true);
    assert.equal(isManualScrollKey("ArrowUp", buttonLike), true);
    assert.equal(isManualScrollKey("PageDown", buttonLike), true);
    assert.equal(isManualScrollKey("PageUp", buttonLike), true);
    assert.equal(isManualScrollKey("Home", buttonLike), true);
    assert.equal(isManualScrollKey("End", buttonLike), true);
  });

  it("ignores keys aimed at sliders and other form controls", () => {
    assert.equal(isManualScrollKey("ArrowLeft", sliderLike), false);
    assert.equal(isManualScrollKey("ArrowDown", sliderLike), false);
    assert.equal(isManualScrollKey("Home", sliderLike), false);
    assert.equal(isManualScrollKey("PageDown", sliderLike), false);
    assert.equal(isManualScrollKey(" ", sliderLike), false);
  });

  it("keeps a safe reading band for unusable viewport heights", () => {
    assert.deepEqual(computeReadingBounds(Number.NaN), { top: 0, bottom: 0 });
    assert.deepEqual(computeReadingBounds(-50), { top: 0, bottom: 0 });
    assert.deepEqual(computeReadingBounds(Infinity), { top: 0, bottom: 0 });
  });
});
