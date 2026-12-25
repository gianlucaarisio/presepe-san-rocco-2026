import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AlignmentItem } from "../data-model/alignment.ts";
import {
  buildParagraphStartTimes,
  getAlignedParagraphs,
  getParagraphNavigation,
  getParagraphSeekTargetMs,
} from "./navigation.ts";

const item = (
  id: string,
  paragraphId: string,
  startMs: number,
  endMs: number,
): AlignmentItem => ({ id, paragraphId, startMs, endMs });

const items: AlignmentItem[] = [
  item("a1", "p-1", 0, 1000),
  item("a2", "p-2", 1000, 2500), // touches a1
  item("a3", "p-3", 3000, 4000), // 500ms gap after a2
  item("a4", "p-4", 4000, 5000), // touches a3
];

const targets = getAlignedParagraphs(items);

describe("paragraph alignment targets", () => {
  it("maps every aligned paragraph to its exact alignment start", () => {
    assert.deepEqual(getAlignedParagraphs(items), [
      { paragraphId: "p-1", startMs: 0, endMs: 1000 },
      { paragraphId: "p-2", startMs: 1000, endMs: 2500 },
      { paragraphId: "p-3", startMs: 3000, endMs: 4000 },
      { paragraphId: "p-4", startMs: 4000, endMs: 5000 },
    ]);
    assert.equal(getParagraphSeekTargetMs(items, "p-1"), 0);
    assert.equal(getParagraphSeekTargetMs(items, "p-3"), 3000);
    assert.equal(getParagraphSeekTargetMs(items, "p-4"), 4000);
  });

  it("returns null for unaligned paragraphs and missing/invalid alignment", () => {
    assert.equal(getParagraphSeekTargetMs(items, "p-unaligned"), null);
    assert.equal(getParagraphSeekTargetMs(null, "p-1"), null);
    assert.equal(getParagraphSeekTargetMs(undefined, "p-1"), null);
    assert.equal(getParagraphSeekTargetMs([], "p-1"), null);
    assert.deepEqual(getAlignedParagraphs(null), []);
    assert.deepEqual(getAlignedParagraphs([]), []);
  });

  it("ignores malformed items and keeps the earliest duplicate", () => {
    const noisy: AlignmentItem[] = [
      item("bad-1", "p-bad", Number.NaN, 100),
      item("bad-2", "p-bad2", -5, 10),
      item("bad-3", "p-bad3", 500, 400),
      item("ok-1", "p-ok", 100, 300),
      item("dup-late", "p-ok", 400, 600),
      item("ok-2", "p-later", 300, 500),
    ];
    assert.deepEqual(getAlignedParagraphs(noisy), [
      { paragraphId: "p-ok", startMs: 100, endMs: 300 },
      { paragraphId: "p-later", startMs: 300, endMs: 500 },
    ]);
    const starts = buildParagraphStartTimes(items);
    assert.equal(starts.get("p-2"), 1000);
    assert.equal(starts.get("missing"), undefined);
    assert.equal(buildParagraphStartTimes(null).size, 0);
  });
});

describe("getParagraphNavigation", () => {
  it("moves between aligned paragraphs when one is active", () => {
    assert.deepEqual(getParagraphNavigation(targets, "p-1", 500), {
      previous: null,
      next: targets[1],
    });
    assert.deepEqual(getParagraphNavigation(targets, "p-2", 1500), {
      previous: targets[0],
      next: targets[2],
    });
    assert.deepEqual(getParagraphNavigation(targets, "p-4", 4500), {
      previous: targets[2],
      next: null,
    });
  });

  it("resolves neighbours from the position inside a gap", () => {
    // Gap 2500..3000: previous is the last finished paragraph, next the upcoming one.
    assert.deepEqual(getParagraphNavigation(targets, null, 2500), {
      previous: targets[1],
      next: targets[2],
    });
    assert.deepEqual(getParagraphNavigation(targets, null, 2750), {
      previous: targets[1],
      next: targets[2],
    });
  });

  it("handles before first, after last and audio end", () => {
    const delayed = getAlignedParagraphs([item("d1", "p-x", 500, 900)]);
    assert.deepEqual(getParagraphNavigation(delayed, null, 0), {
      previous: null,
      next: delayed[0],
    });
    assert.deepEqual(getParagraphNavigation(targets, null, 5000), {
      previous: targets[3],
      next: null,
    });
    assert.deepEqual(getParagraphNavigation(targets, null, 9000), {
      previous: targets[3],
      next: null,
    });
  });

  it("treats a target starting exactly at the position as already reached", () => {
    // At exactly p-2's start with nothing reported active, p-2 is the most
    // recent target (previous), never skipped as "next".
    assert.deepEqual(getParagraphNavigation(targets, null, 1000), {
      previous: targets[1],
      next: targets[2],
    });
    assert.deepEqual(getParagraphNavigation(targets, null, 0), {
      previous: targets[0],
      next: targets[1],
    });
  });

  it("is empty without alignment or with unusable positions", () => {
    assert.deepEqual(getParagraphNavigation([], null, 1000), {
      previous: null,
      next: null,
    });
    assert.deepEqual(getParagraphNavigation(targets, null, Number.NaN), {
      previous: null,
      next: null,
    });
  });
});
