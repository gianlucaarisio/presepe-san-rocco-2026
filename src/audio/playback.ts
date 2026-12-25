/**
 * Framework-agnostic playback controller: the single source of truth for
 * audio playback state. Encapsulates one `HTMLAudioElement`, its native
 * events, source fallback and cleanup. Independent from React (usable from
 * any UI) and from text-synchronization logic (Step 5 consumes the snapshot).
 *
 * SSR: construct only on the client (the React provider does this in an
 * effect); the module itself touches no DOM globals at import time.
 */
import type { AudioSource } from "../data-model/audio";

export type PlaybackStatus =
  "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export type PlaybackErrorCode = "no_sources" | "media" | "play_blocked";

export interface PlaybackError {
  code: PlaybackErrorCode;
  message: string;
}

export interface PlaybackState {
  status: PlaybackStatus;
  /** Current position in integer milliseconds. */
  currentTimeMs: number;
  /** Media duration in integer milliseconds; null while unknown/infinite. */
  durationMs: number | null;
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** Index of the active entry in the track's `sources` (fallback order). */
  sourceIndex: number;
  error: PlaybackError | null;
}

export const IDLE_PLAYBACK_STATE: PlaybackState = Object.freeze({
  status: "idle",
  currentTimeMs: 0,
  durationMs: null,
  volume: 1,
  muted: false,
  sourceIndex: 0,
  error: null,
});

export type PlaybackListener = () => void;

export interface PlaybackControllerOptions {
  /** Ordered by preference; next source is tried when the browser fails one. */
  sources: readonly AudioSource[];
  preload?: "none" | "metadata" | "auto";
  initialVolume?: number;
  initialMuted?: boolean;
  /** Test seam; defaults to `() => new Audio()`. */
  createAudio?: () => HTMLAudioElement;
}

const ERROR_MESSAGES: Record<PlaybackErrorCode, string> = {
  no_sources: "Nessuna traccia audio disponibile.",
  media: "Impossibile caricare l'audio.",
  play_blocked: "Premi play per ascoltare.",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toMs(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0
    ? Math.round(seconds * 1000)
    : 0;
}

function toDurationMs(seconds: number): number | null {
  return Number.isFinite(seconds) && seconds > 0
    ? Math.round(seconds * 1000)
    : null;
}

export class PlaybackController {
  readonly #audio: HTMLAudioElement;
  #sources: readonly AudioSource[];
  #state: PlaybackState;
  #listeners = new Set<PlaybackListener>();
  #disposed = false;

  constructor(options: PlaybackControllerOptions) {
    this.#sources = options.sources;
    const volume = clamp(options.initialVolume ?? 1, 0, 1);
    const muted = options.initialMuted ?? false;

    this.#audio = (options.createAudio ?? (() => new Audio()))();
    this.#audio.preload = options.preload ?? "metadata";
    this.#audio.volume = volume;
    this.#audio.muted = muted;

    this.#state = {
      ...IDLE_PLAYBACK_STATE,
      volume,
      muted,
      status: this.#sources.length > 0 ? "loading" : "error",
      error:
        this.#sources.length > 0
          ? null
          : { code: "no_sources", message: ERROR_MESSAGES.no_sources },
    };

    this.#attachListeners();
    if (this.#sources.length > 0) this.#loadSource(0);
  }

  // -- Public store API -----------------------------------------------------

  getSnapshot = (): PlaybackState => this.#state;

  subscribe = (listener: PlaybackListener): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  // -- Controls -------------------------------------------------------------

  play = async (): Promise<void> => {
    if (this.#disposed) return;
    const { status, error } = this.#state;
    if (status === "error" && error?.code !== "play_blocked") return;

    if (status === "ended") {
      this.#safeSetTime(0);
      this.#update({ currentTimeMs: 0 });
    }
    if (error?.code === "play_blocked") this.#update({ error: null });

    try {
      await this.#audio.play();
      if (this.#disposed) return;
      if (this.#audio.ended) {
        this.#update({ status: "ended" });
      } else if (!this.#audio.paused) {
        this.#update({ status: "playing" });
      }
    } catch (cause) {
      if (this.#disposed) return;
      const name = (cause as { name?: string } | null)?.name;
      // Interrupted by pause() or a source change: not an error.
      if (name === "AbortError") return;
      if (name === "NotAllowedError") {
        this.#update({
          status: this.#audio.paused ? "paused" : this.#state.status,
          error: { code: "play_blocked", message: ERROR_MESSAGES.play_blocked },
        });
        return;
      }
      this.#update({
        status: "error",
        error: { code: "media", message: ERROR_MESSAGES.media },
      });
    }
  };

  pause = (): void => {
    if (this.#disposed) return;
    this.#audio.pause();
    const { status } = this.#state;
    if (status === "playing" || status === "loading") {
      this.#update({ status: "paused" });
    }
  };

  toggle = (): Promise<void> => {
    const { status } = this.#state;
    if (status === "playing" || (status === "loading" && !this.#audio.paused)) {
      this.pause();
      return Promise.resolve();
    }
    return this.play();
  };

  /** Seek to an absolute position in milliseconds (clamped to [0, duration]). */
  seekTo = (timeMs: number): void => {
    if (this.#disposed || !Number.isFinite(timeMs)) return;
    // A fatal load/play failure (status "error") is not seekable, mirroring
    // play(): the slider is disabled in that state, so paragraph clicks must
    // not move the position either. Recoverable play_blocked keeps the
    // "paused" status and stays seekable.
    if (this.#state.status === "error") return;
    const max =
      this.#state.durationMs !== null ? this.#state.durationMs : Infinity;
    const target = clamp(Math.round(timeMs), 0, max);
    if (!this.#safeSetTime(target)) return;

    const patch: Partial<PlaybackState> = { currentTimeMs: target };
    if (this.#state.status === "ended" && target < max) {
      patch.status = this.#audio.paused ? "paused" : "playing";
    }
    this.#update(patch);
  };

  setVolume = (value: number): void => {
    if (this.#disposed || !Number.isFinite(value)) return;
    const volume = clamp(value, 0, 1);
    this.#audio.volume = volume;
    this.#update({ volume });
  };

  setMuted = (muted: boolean): void => {
    if (this.#disposed) return;
    this.#audio.muted = muted;
    this.#update({ muted });
  };

  toggleMute = (): void => {
    this.setMuted(!this.#state.muted);
  };

  /** Replace the source list (track change): resets position/state, keeps volume/mute. */
  setSources = (sources: readonly AudioSource[]): void => {
    if (this.#disposed) return;
    this.#sources = sources;

    // Stop any current playback; the async `pause` event that follows is
    // ignored because we transition straight to "loading"/"error".
    this.#audio.pause();

    if (sources.length === 0) {
      this.#detachSource();
      this.#update({
        status: "error",
        currentTimeMs: 0,
        durationMs: null,
        sourceIndex: 0,
        error: { code: "no_sources", message: ERROR_MESSAGES.no_sources },
      });
      return;
    }
    this.#loadSource(0);
  };

  dispose = (): void => {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#detachListeners();
    this.#sources = [];
    this.#audio.pause();
    this.#detachSource();
    this.#listeners.clear();
  };

  // -- Internals ------------------------------------------------------------

  #audioEventHandlers: Array<[string, () => void]> = [];

  #attachListeners(): void {
    this.#audioEventHandlers = [
      ["loadedmetadata", this.#onLoadedMetadata],
      ["durationchange", this.#onDurationChange],
      ["timeupdate", this.#onTimeUpdate],
      ["playing", this.#onPlaying],
      ["waiting", this.#onWaiting],
      ["pause", this.#onPause],
      ["seeked", this.#onSeeked],
      ["ended", this.#onEnded],
      ["error", this.#onError],
      ["volumechange", this.#onVolumeChange],
    ];
    for (const [type, handler] of this.#audioEventHandlers) {
      this.#audio.addEventListener(type, handler);
    }
  }

  #detachListeners(): void {
    for (const [type, handler] of this.#audioEventHandlers) {
      this.#audio.removeEventListener(type, handler);
    }
    this.#audioEventHandlers = [];
  }

  #detachSource(): void {
    this.#audio.removeAttribute("src");
    try {
      this.#audio.load();
    } catch {
      // Ignore environments where unload is not implemented.
    }
  }

  #loadSource(index: number): void {
    const source = this.#sources[index];
    if (!source) {
      this.#update({
        status: "error",
        error: { code: "no_sources", message: ERROR_MESSAGES.no_sources },
      });
      return;
    }
    this.#audio.src = source.src;
    this.#update({
      status: "loading",
      currentTimeMs: 0,
      durationMs: null,
      sourceIndex: index,
      error: null,
    });
    try {
      this.#audio.load();
    } catch {
      // Assignment to `src` already starts loading in environments without load().
    }
  }

  #safeSetTime(timeMs: number): boolean {
    try {
      this.#audio.currentTime = timeMs / 1000;
      return true;
    } catch {
      // e.g. seeking before metadata is available
      return false;
    }
  }

  #currentDurationMs(): number | null {
    return toDurationMs(this.#audio.duration);
  }

  #update(patch: Partial<PlaybackState>): void {
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof PlaybackState>) {
      if (this.#state[key] !== patch[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.#state = { ...this.#state, ...patch };
    for (const listener of [...this.#listeners]) listener();
  }

  #fail(code: PlaybackErrorCode): void {
    this.#update({
      status: "error",
      error: { code, message: ERROR_MESSAGES[code] },
    });
  }

  #onLoadedMetadata = (): void => {
    if (this.#disposed) return;
    const audio = this.#audio;
    const status = audio.paused
      ? audio.ended
        ? "ended"
        : "paused"
      : "playing";
    this.#update({ durationMs: this.#currentDurationMs(), status });
  };

  #onDurationChange = (): void => {
    if (this.#disposed) return;
    this.#update({ durationMs: this.#currentDurationMs() });
  };

  #onTimeUpdate = (): void => {
    if (this.#disposed) return;
    this.#update({ currentTimeMs: toMs(this.#audio.currentTime) });
  };

  #onPlaying = (): void => {
    if (this.#disposed) return;
    // Actually playing supersedes any earlier blocked/failure message.
    this.#update({ status: "playing", error: null });
  };

  #onWaiting = (): void => {
    if (this.#disposed) return;
    if (!this.#audio.paused && this.#state.status === "playing") {
      this.#update({ status: "loading" });
    }
  };

  #onPause = (): void => {
    if (this.#disposed) return;
    // Only handles pauses not initiated through pause() (e.g. OS/media keys);
    // stale pause events from a source switch see status "loading".
    if (this.#state.status === "playing") {
      this.#update({ status: this.#audio.ended ? "ended" : "paused" });
    }
  };

  #onSeeked = (): void => {
    if (this.#disposed) return;
    const patch: Partial<PlaybackState> = {
      currentTimeMs: toMs(this.#audio.currentTime),
    };
    if (this.#state.status === "ended" && !this.#audio.ended) {
      patch.status = this.#audio.paused ? "paused" : "playing";
    }
    this.#update(patch);
  };

  #onEnded = (): void => {
    if (this.#disposed) return;
    const durationMs = this.#currentDurationMs() ?? this.#state.durationMs;
    this.#update({
      status: "ended",
      currentTimeMs: durationMs ?? toMs(this.#audio.currentTime),
    });
  };

  #onError = (): void => {
    if (this.#disposed) return;
    // Stale error events: after setSources([]) the element is unloaded and
    // may still fire "error"; that must not overwrite the no_sources state.
    // Likewise, repeated error events after the last source already failed
    // must not churn listeners with an identical media failure.
    if (this.#sources.length === 0) return;
    if (this.#state.status === "error" && this.#state.error?.code === "media") {
      return;
    }
    const nextIndex = this.#state.sourceIndex + 1;
    if (nextIndex < this.#sources.length) {
      this.#loadSource(nextIndex);
      return;
    }
    this.#fail("media");
  };

  #onVolumeChange = (): void => {
    if (this.#disposed) return;
    this.#update({
      volume: this.#audio.volume,
      muted: this.#audio.muted,
    });
  };
}
