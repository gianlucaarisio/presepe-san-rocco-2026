import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AlignmentItem } from "../data-model/alignment.ts";
import { resolveActiveParagraphId } from "./activeParagraph.ts";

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

describe("resolveActiveParagraphId", () => {
  it("returns null without alignment or with unusable positions", () => {
    assert.equal(resolveActiveParagraphId(undefined, 500), null);
    assert.equal(resolveActiveParagraphId(null, 500), null);
    assert.equal(resolveActiveParagraphId([], 500), null);
    assert.equal(resolveActiveParagraphId(items, -1), null);
    assert.equal(resolveActiveParagraphId(items, Number.NaN), null);
    assert.equal(resolveActiveParagraphId(items, Infinity), null);
  });

  it("maps positions inside an interval to its paragraph", () => {
    assert.equal(resolveActiveParagraphId(items, 0), "p-1");
    assert.equal(resolveActiveParagraphId(items, 500), "p-1");
    assert.equal(resolveActiveParagraphId(items, 999), "p-1");
    assert.equal(resolveActiveParagraphId(items, 1500), "p-2");
    assert.equal(resolveActiveParagraphId(items, 3500), "p-3");
    assert.equal(resolveActiveParagraphId(items, 4500), "p-4");
  });

  it("treats starts as inclusive and ends as exclusive at boundaries", () => {
    // 1000 is the end of p-1 and the start of p-2 -> next paragraph.
    assert.equal(resolveActiveParagraphId(items, 1000), "p-2");
    // 4000 is the end of p-3 and the start of p-4.
    assert.equal(resolveActiveParagraphId(items, 4000), "p-4");
    // Last end boundary: nothing active.
    assert.equal(resolveActiveParagraphId(items, 5000), null);
  });

  it("returns null inside gaps, before the first item and after the end", () => {
    assert.equal(resolveActiveParagraphId(items, 2500), null);
    assert.equal(resolveActiveParagraphId(items, 2999), null);
    assert.equal(resolveActiveParagraphId(items, 3000), "p-3");
    assert.equal(resolveActiveParagraphId(items, 9000), null);

    const delayed = [item("b1", "p-x", 500, 900)];
    assert.equal(resolveActiveParagraphId(delayed, 0), null);
    assert.equal(resolveActiveParagraphId(delayed, 499), null);
    assert.equal(resolveActiveParagraphId(delayed, 500), "p-x");
  });

  it("resolves arbitrary seeks forwards and backwards", () => {
    assert.equal(resolveActiveParagraphId(items, 4200), "p-4");
    assert.equal(resolveActiveParagraphId(items, 1200), "p-2");
    assert.equal(resolveActiveParagraphId(items, 3200), "p-3");
    assert.equal(resolveActiveParagraphId(items, 0), "p-1");
  });

  it("handles pause/resume by deriving solely from the position", () => {
    // Same position always yields the same paragraph regardless of transport.
    assert.equal(resolveActiveParagraphId(items, 2000), "p-2");
    assert.equal(resolveActiveParagraphId(items, 2000), "p-2");
  });

  it("returns null at audio end (position at/after final alignment end)", () => {
    const lastEnd = items.at(-1)?.endMs;
    assert.equal(lastEnd, 5000);
    assert.equal(resolveActiveParagraphId(items, 5000), null);
    assert.equal(resolveActiveParagraphId(items, 5001), null);
    assert.equal(resolveActiveParagraphId(items, 368_100), null);
  });

  it("never activates malformed intervals", () => {
    const degenerate = [item("z1", "p-z", 1000, 1000)];
    assert.equal(resolveActiveParagraphId(degenerate, 1000), null);
    const inverted = [item("z2", "p-z", 1000, 500)];
    assert.equal(resolveActiveParagraphId(inverted, 750), null);
    assert.equal(resolveActiveParagraphId(inverted, 1200), null);
  });

  it("supports a single-item alignment", () => {
    const single = [item("s1", "p-only", 0, 1000)];
    assert.equal(resolveActiveParagraphId(single, 0), "p-only");
    assert.equal(resolveActiveParagraphId(single, 999), "p-only");
    assert.equal(resolveActiveParagraphId(single, 1000), null);
  });
});
