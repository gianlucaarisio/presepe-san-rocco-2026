import { Fragment } from "react";
import type { Paragraph, RichTextRun } from "../data-model";

export interface ParagraphTextProps {
  paragraph: Paragraph;
  active?: boolean;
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
 */
export function ParagraphText({
  paragraph,
  active = false,
}: ParagraphTextProps) {
  return (
    <p
      id={`paragraph-${paragraph.id}`}
      data-paragraph-id={paragraph.id}
      data-active={active ? "true" : undefined}
      aria-current={active ? "true" : undefined}
      className="reader-paragraph whitespace-pre-line"
    >
      {paragraph.runs.map((run, index) => (
        <Fragment key={index}>
          <RichTextRunView run={run} />
        </Fragment>
      ))}
    </p>
  );
}
