import { Fragment, memo } from "react";
import type { Paragraph, RichTextRun } from "../data-model";
import { paragraphElementId } from "../reader/domIds";

export interface ParagraphTextProps {
  paragraph: Paragraph;
  active?: boolean;
  /** Start time (ms) from alignment; null/undefined when unaligned. */
  seekTargetMs?: number | null;
  /** Seek handler supplied only by the reader when alignment is available. */
  onSeek?: (timeMs: number) => void;
}

function RichTextRunView({ run }: { run: RichTextRun }) {
  if (run.bold && run.italic) {
    return (
      <strong>
        <em>{run.text}</em>
      </strong>
    );
  }
  if (run.bold) return <strong>{run.text}</strong>;
  if (run.italic) return <em>{run.text}</em>;
  return <>{run.text}</>;
}

/**
 * Renders one editorial paragraph. Highlight state is expressed as data/ARIA
 * attributes; the visual treatment lives in index.css (.reader-paragraph).
 * Line breaks inside runs are preserved via `whitespace-pre-line`.
 *
 * Aligned paragraphs wrap their runs in a native button so they are clickable
 * and keyboard-operable (Enter/Space) without changing the text or block
 * structure. Paragraphs without alignment render as plain, non-interactive
 * text, so they can never trigger an invalid seek. `aria-current` lives on
 * the button when interactive (announced by assistive tech on focus) and on
 * the paragraph otherwise. Memoized: props are stable except `active`, so
 * position ticks only re-render the paragraphs whose highlight toggles.
 */
export const ParagraphText = memo(function ParagraphText({
  paragraph,
  active = false,
  seekTargetMs = null,
  onSeek,
}: ParagraphTextProps) {
  const seekTarget =
    typeof seekTargetMs === "number" &&
    Number.isFinite(seekTargetMs) &&
    seekTargetMs >= 0
      ? seekTargetMs
      : null;
  const aligned = seekTarget !== null && onSeek !== undefined;

  const content = paragraph.runs.map((run, index) => (
    <Fragment key={index}>
      <RichTextRunView run={run} />
    </Fragment>
  ));

  return (
    <p
      id={paragraphElementId(paragraph.id)}
      data-paragraph-id={paragraph.id}
      data-active={active ? "true" : undefined}
      data-aligned={aligned ? "true" : "false"}
      aria-current={active && !aligned ? "true" : undefined}
      className="reader-paragraph whitespace-pre-line"
    >
      {seekTarget !== null && onSeek ? (
        <button
          type="button"
          className="reader-paragraph__trigger"
          aria-current={active ? "true" : undefined}
          aria-describedby="reader-instructions"
          onClick={() => onSeek(seekTarget)}
        >
          {content}
        </button>
      ) : (
        content
      )}
    </p>
  );
});
