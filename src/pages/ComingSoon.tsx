import React from "react";

const ComingSoon: React.FC = () => {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-bg-primary)] px-6 py-12 text-center font-sans text-[var(--color-text-primary)] antialiased">
      <div className="animate-fade-in-up flex w-full max-w-sm flex-col items-center">
        <span className="mb-8 text-md font-semibold uppercase tracking-widest opacity-60">
          Presepe San Rocco 2026
        </span>

        <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-start)] bg-white/60 px-4 py-1.5 text-sm font-medium shadow-sm">
          <span
            className="h-2 w-2 animate-pulse rounded-full bg-[var(--color-accent-end)]"
            aria-hidden="true"
          />
          Sviluppo in corso
        </span>

        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          Sito in costruzione
        </h1>

        <div
          className="mt-4 h-2 w-16 rounded-full bg-[var(--color-accent-end)]"
          aria-hidden="true"
        />

        <p className="mt-6 text-base leading-relaxed opacity-80 sm:text-lg">
          Stiamo preparando qualcosa di speciale. Torna a trovarci presto!
        </p>
      </div>
    </main>
  );
};

export default ComingSoon;
