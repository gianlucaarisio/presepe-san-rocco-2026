import { useRef, type ChangeEvent, type ReactNode } from "react";
import { usePlayback } from "../audio";
import type {
  AlignedParagraphTarget,
  ParagraphNavigation,
} from "../reader/navigation";
import { PLAYBACK_BAR_ID } from "../reader/domIds";

export interface PlaybackBarProps {
  navigation: ParagraphNavigation;
  onNavigateParagraph: (target: AlignedParagraphTarget) => void;
  autoScrollSuspended: boolean;
  onResumeAutoScroll: () => void;
  /** Called before starting playback (paused -> playing / retry / replay). */
  onPlaybackRequested: () => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onSeek: (timeMs: number) => void;
}

const SLIDER_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

function formatTime(timeMs: number): string {
  if (!Number.isFinite(timeMs) || timeMs < 0) return "0:00";
  const totalSeconds = Math.floor(timeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function PlayIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
    </svg>
  );
}

function SkipPreviousIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 6h2v12H6zm3.5 6L18 6v12z" />
    </svg>
  );
}

function SkipNextIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M16 6h2v12h-2zM6 6l8.5 6L6 18z" />
    </svg>
  );
}

function VolumeOnIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
    </svg>
  );
}

function VolumeOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z" />
    </svg>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="player-button inline-flex h-11 w-11 shrink-0 items-center justify-center cursor-pointer rounded-xl border border-(--color-text-primary)/15 bg-white text-(--color-text-primary) transition-all hover:bg-(--color-accent-start)/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * Player dock for the shared audio controller. It reads the single playback
 * snapshot via `usePlayback` and exposes transport, seek, paragraph stepping,
 * mute and the auto-scroll resume control. All state comes from the shared
 * controller; only the transient slider-drag flag is local. The primary
 * button deliberately has no `aria-label`: its visible text ("Ascolta",
 * "Pausa", ...) is the accessible name, so speech-input users can activate it
 * by saying the label they see (WCAG Label in Name), framed by the labelled
 * player section.
 */
export function PlaybackBar({
  navigation,
  onNavigateParagraph,
  autoScrollSuspended,
  onResumeAutoScroll,
  onPlaybackRequested,
  onScrubStart,
  onScrubEnd,
  onSeek,
}: PlaybackBarProps) {
  const {
    status,
    currentTimeMs,
    durationMs,
    muted,
    error,
    toggle,
    toggleMute,
  } = usePlayback();

  const scrubbingRef = useRef(false);

  const isPlaying = status === "playing";
  const isLoading = status === "loading";
  const isBlocked = error?.code === "play_blocked";
  const isFatalError =
    status === "error" && error !== null && error.code !== "play_blocked";
  const canSeek = durationMs !== null && durationMs > 0 && !isFatalError;
  const sliderMax = durationMs ?? 0;
  const sliderValue =
    durationMs !== null
      ? Math.min(
          durationMs,
          Math.max(0, Math.round(currentTimeMs / 1000) * 1000),
        )
      : 0;

  const buttonLabel = isFatalError
    ? "Audio non disponibile"
    : isLoading
      ? "Caricamento..."
      : isPlaying
        ? "Pausa"
        : isBlocked
          ? "Riprova"
          : status === "ended"
            ? "Riascolta"
            : "Ascolta";

  const startScrub = () => {
    if (scrubbingRef.current) return;
    scrubbingRef.current = true;
    onScrubStart();
  };

  const endScrub = () => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    onScrubEnd();
  };

  const handleSeekChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextMs = Number(event.target.value);
    if (!Number.isFinite(nextMs)) return;
    onSeek(nextMs);
  };

  const handleToggle = () => {
    if (
      status === "paused" ||
      status === "ended" ||
      (status === "error" && error?.code === "play_blocked")
    ) {
      onPlaybackRequested();
    }
    void toggle();
  };

  const handleNavigate = (target: AlignedParagraphTarget | null) => {
    if (target) onNavigateParagraph(target);
  };

  return (
    <div
      id={PLAYBACK_BAR_ID}
      className="player-dock fixed inset-x-0 bottom-0 z-50 px-3 sm:px-4"
    >
      <section
        aria-label="Controlli della guida audio"
        className="mx-auto max-w-2xl rounded-2xl border border-(--color-text-primary)/10 bg-white/95 p-3 shadow-xl backdrop-blur-md sm:p-4"
      >
        {error && (
          <p
            role="status"
            aria-live="polite"
            className="mb-2 text-center text-sm font-medium text-red-600"
          >
            {error.message}
          </p>
        )}

        {autoScrollSuspended && !isFatalError && (
          <div
            role="status"
            aria-live="polite"
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--color-accent-start)/70 px-3 py-2 text-xs font-medium sm:text-sm"
          >
            <span>Scorrimento automatico sospeso</span>
            <button
              type="button"
              onClick={onResumeAutoScroll}
              className="player-follow-button inline-flex min-h-11 items-center rounded-lg bg-(--color-text-primary) px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-700"
            >
              Riprendi
            </button>
          </div>
        )}

        <div className="mb-2 flex items-center gap-2 sm:gap-3">
          <span className="w-11 shrink-0 text-center font-mono text-xs tabular-nums opacity-70">
            {formatTime(currentTimeMs)}
          </span>
          <input
            type="range"
            min={0}
            max={sliderMax}
            step={1000}
            value={sliderValue}
            onChange={handleSeekChange}
            onPointerDown={(event) => {
              // Capture the pointer so pointerup/lostpointercapture always
              // reach this input even if released off the slider; otherwise
              // the scrubbing flag could stick and block auto-scroll.
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // Synthetic/stale pointer: lostpointercapture/blur still end it.
              }
              startScrub();
            }}
            onPointerUp={endScrub}
            onPointerCancel={endScrub}
            onLostPointerCapture={endScrub}
            onTouchStart={startScrub}
            onTouchEnd={endScrub}
            onTouchCancel={endScrub}
            onKeyDown={(event) => {
              if (SLIDER_KEYS.has(event.key)) startScrub();
            }}
            onKeyUp={(event) => {
              if (SLIDER_KEYS.has(event.key)) endScrub();
            }}
            onBlur={endScrub}
            disabled={!canSeek}
            aria-label="Posizione dell'audio"
            aria-valuetext={
              durationMs !== null
                ? `${formatTime(sliderValue)} di ${formatTime(durationMs)}`
                : "Durata non disponibile"
            }
            className="player-range min-w-0 flex-1"
          />
          <span className="w-11 shrink-0 text-right font-mono text-xs tabular-nums opacity-70">
            {durationMs !== null ? formatTime(durationMs) : "--:--"}
          </span>
        </div>

        <div className="flex items-center justify-center gap-2 sm:gap-3">
          <IconButton
            label="Paragrafo precedente"
            onClick={() => handleNavigate(navigation.previous)}
            disabled={!navigation.previous}
          >
            <SkipPreviousIcon />
          </IconButton>

          <button
            type="button"
            onClick={handleToggle}
            disabled={isFatalError}
            className="player-primary inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-(--color-text-primary) px-3 py-2 text-sm leading-tight font-bold text-white shadow-lg cursor-pointer transition-all hover:bg-slate-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-base"
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
            <span className="min-w-0 text-center">{buttonLabel}</span>
          </button>

          <IconButton
            label="Paragrafo successivo"
            onClick={() => handleNavigate(navigation.next)}
            disabled={!navigation.next}
          >
            <SkipNextIcon />
          </IconButton>

          <button
            type="button"
            aria-label={muted ? "Riattiva audio" : "Disattiva audio"}
            title={muted ? "Riattiva audio" : "Disattiva audio"}
            aria-pressed={muted}
            onClick={toggleMute}
            className="player-button inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--color-text-primary)/15 bg-white text-(--color-text-primary) cursor-pointer transition-all hover:bg-(--color-accent-start)/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
          </button>
        </div>
      </section>
    </div>
  );
}
