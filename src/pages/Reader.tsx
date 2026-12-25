import { useMemo, type ReactNode } from "react";
import { usePlayback } from "../audio";
import { ParagraphText } from "../components/ParagraphText";
import { PlaybackBar } from "../components/PlaybackBar";
import type { ReaderExperience } from "../content";
import type { Block, Paragraph } from "../data-model";
import { resolveActiveParagraphId } from "../reader/activeParagraph";

export interface ReaderProps {
  experience: ReaderExperience;
}

function renderParagraph(
  paragraph: Paragraph,
  activeParagraphId: string | null,
): ReactNode {
  return (
    <ParagraphText
      key={paragraph.id}
      paragraph={paragraph}
      active={paragraph.id === activeParagraphId}
    />
  );
}

function renderBlock(
  block: Block,
  activeParagraphId: string | null,
): ReactNode {
  switch (block.type) {
    case "paragraph":
      return renderParagraph(block.paragraph, activeParagraphId);
    case "quote":
      return (
        <figure
          key={block.id}
          className="mb-8 rounded-xl border border-(--color-accent-end) bg-white/60 p-5 shadow-sm"
        >
          <blockquote className="italic">
            {renderParagraph(block.paragraph, activeParagraphId)}
          </blockquote>
          {block.attribution && (
            <figcaption className="text-right text-sm font-semibold opacity-70">
              — {block.attribution}
            </figcaption>
          )}
        </figure>
      );
    case "prayer":
      return (
        <div
          key={block.id}
          className="mb-8 rounded-2xl bg-(--color-accent-start)/60 px-5 py-6 text-center"
        >
          {block.paragraphs.map((paragraph) =>
            renderParagraph(paragraph, activeParagraphId),
          )}
        </div>
      );
  }
}

export default function Reader({ experience }: ReaderProps) {
  const { currentTimeMs } = usePlayback();

  const activeParagraphId = useMemo(
    () => resolveActiveParagraphId(experience.alignment?.items, currentTimeMs),
    [experience.alignment, currentTimeMs],
  );

  const { document } = experience;
  const [firstSection, ...otherSections] = document.sections;
  // First section heading is the main title; document.title is the subtitle.
  const mainTitle = firstSection?.heading ?? document.title;
  const subtitle = firstSection?.heading ? document.title : null;

  return (
    <div className="min-h-dvh bg-(--color-bg-primary) font-sans text-(--color-text-primary) antialiased">
      <main className="mx-auto max-w-2xl px-6 py-10 pb-40">
        <article>
          <header className="mb-10 text-center">
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl">
              {mainTitle}
            </h1>
            {subtitle && (
              <p className="mt-3 text-sm font-semibold tracking-widest uppercase opacity-60">
                {subtitle}
              </p>
            )}
            <div
              className="mx-auto mt-5 h-1.5 w-16 rounded-full bg-(--color-accent-end)"
              aria-hidden="true"
            />
          </header>

          {firstSection && (
            <section className="mb-10">
              {firstSection.blocks.map((block) =>
                renderBlock(block, activeParagraphId),
              )}
            </section>
          )}

          {otherSections.map((section) => {
            const headingId = section.heading
              ? `section-${section.id}-heading`
              : undefined;
            return (
              <section
                key={section.id}
                className="mb-10"
                aria-labelledby={headingId}
              >
                {section.heading && (
                  <h2
                    id={headingId}
                    className="mb-5 border-l-4 border-(--color-accent-end) pl-4 text-2xl leading-snug font-semibold"
                  >
                    {section.heading}
                  </h2>
                )}
                {section.blocks.map((block) =>
                  renderBlock(block, activeParagraphId),
                )}
              </section>
            );
          })}
        </article>
      </main>

      <PlaybackBar />
    </div>
  );
}
