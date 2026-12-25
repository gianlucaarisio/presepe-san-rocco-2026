import { createContext } from "react";
import type { PlaybackController, PlaybackState } from "./playback";

export interface PlaybackContextValue {
  state: PlaybackState;
  /** Null before the client-side controller has been attached. */
  getController: () => PlaybackController | null;
}

export const PlaybackContext = createContext<PlaybackContextValue | null>(null);
