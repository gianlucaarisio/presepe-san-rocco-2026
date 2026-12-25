import { useContext, useMemo } from "react";
import { PlaybackContext } from "./PlaybackContext";
import type { PlaybackState } from "./playback";

export interface PlaybackControls {
  play: () => Promise<void>;
  pause: () => void;
  toggle: () => Promise<void>;
  seekTo: (timeMs: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
}

export type Playback = PlaybackState & PlaybackControls;

/**
 * Read the shared playback state and controls. Must be used under
 * `<PlaybackProvider>`; all consumers see the same controller snapshot.
 */
export function usePlayback(): Playback {
  const context = useContext(PlaybackContext);
  if (!context) {
    throw new Error("usePlayback must be used within <PlaybackProvider>");
  }
  const { state, getController } = context;

  const controls = useMemo<PlaybackControls>(
    () => ({
      play: () => getController()?.play() ?? Promise.resolve(),
      pause: () => getController()?.pause(),
      toggle: () => getController()?.toggle() ?? Promise.resolve(),
      seekTo: (timeMs) => getController()?.seekTo(timeMs),
      setVolume: (volume) => getController()?.setVolume(volume),
      setMuted: (muted) => getController()?.setMuted(muted),
      toggleMute: () => getController()?.toggleMute(),
    }),
    [getController],
  );

  return useMemo(() => ({ ...state, ...controls }), [state, controls]);
}
