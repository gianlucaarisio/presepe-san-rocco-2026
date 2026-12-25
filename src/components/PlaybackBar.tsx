import { usePlayback } from "../audio";

function formatTime(timeMs: number): string {
  if (!Number.isFinite(timeMs) || timeMs < 0) return "0:00";
  const totalSeconds = Math.floor(timeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** Basic transport controls for the shared audio controller (no seek UI yet). */
export function PlaybackBar() {
  const { status, currentTimeMs, durationMs, error, toggle } = usePlayback();

  const isPlaying = status === "playing";
  const isLoading = status === "loading";
  const isBlocked = error?.code === "play_blocked";
  const isFatalError =
    status === "error" && error !== null && error.code !== "play_blocked";
  const progress =
    durationMs && durationMs > 0
      ? Math.min(100, Math.max(0, (currentTimeMs / durationMs) * 100))
      : 0;

  const buttonLabel = isFatalError
    ? "Audio non disponibile"
    : isLoading
      ? "Caricamento..."
      : isPlaying
        ? "Pausa"
        : isBlocked
          ? "Riprova"
          : "Ascolta";

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-4">
      <div className="mx-auto max-w-2xl rounded-2xl border border-(--color-text-primary)/10 bg-white/90 p-4 shadow-xl backdrop-blur-md">
        {error && (
          <p
            role="status"
            aria-live="polite"
            className="mb-2 text-center text-sm font-medium text-red-600"
          >
            {error.message}
          </p>
        )}

        <div className="mb-3 flex items-center gap-3">
          <span className="w-12 shrink-0 font-mono text-xs opacity-70">
            {formatTime(currentTimeMs)}
          </span>
          <div
            role="progressbar"
            aria-label="Avanzamento audio"
            aria-valuemin={0}
            aria-valuemax={durationMs ?? 0}
            aria-valuenow={Math.min(currentTimeMs, durationMs ?? currentTimeMs)}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--color-text-primary)/10"
          >
            <div
              className="h-full rounded-full bg-(--color-text-primary) transition-[width] duration-200 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="w-12 shrink-0 text-right font-mono text-xs opacity-70">
            {durationMs !== null ? formatTime(durationMs) : "--:--"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            void toggle();
          }}
          disabled={isFatalError}
          aria-label={
            isPlaying
              ? "Metti in pausa la guida audio"
              : "Riproduci la guida audio"
          }
          className="flex w-full items-center cursor-pointer justify-center rounded-xl bg-(--color-text-primary) px-4 py-3 text-base font-bold text-white shadow-lg transition-all hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
