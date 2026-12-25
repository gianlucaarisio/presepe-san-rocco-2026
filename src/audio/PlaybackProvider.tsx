import {
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { AudioSource } from "../data-model/audio";
import { PlaybackContext } from "./PlaybackContext";
import {
  IDLE_PLAYBACK_STATE,
  PlaybackController,
  type PlaybackControllerOptions,
} from "./playback";

export interface PlaybackProviderProps {
  /**
   * Track sources (from the experience manifest / AudioTrack). Pass a stable
   * reference (e.g. a module-level constant): a new reference re-creates the
   * controller and restarts loading.
   */
  sources: readonly AudioSource[];
  preload?: PlaybackControllerOptions["preload"];
  children: ReactNode;
}

/**
 * Owns exactly one PlaybackController for the subtree and exposes it through
 * an external store. The controller is created client-side when React
 * subscribes (never during SSR render) and disposed on unsubscribe/unmount.
 */
export function PlaybackProvider({
  sources,
  preload = "metadata",
  children,
}: PlaybackProviderProps) {
  const controllerRef = useRef<PlaybackController | null>(null);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const controller = new PlaybackController({ sources, preload });
      controllerRef.current = controller;
      const unsubscribe = controller.subscribe(onStoreChange);
      return () => {
        unsubscribe();
        controller.dispose();
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      };
    },
    [sources, preload],
  );

  const getSnapshot = useCallback(
    () => controllerRef.current?.getSnapshot() ?? IDLE_PLAYBACK_STATE,
    [],
  );
  const getServerSnapshot = useCallback(() => IDLE_PLAYBACK_STATE, []);
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const getController = useCallback(() => controllerRef.current, []);
  const value = useMemo(
    () => ({ state, getController }),
    [state, getController],
  );

  return (
    <PlaybackContext.Provider value={value}>
      {children}
    </PlaybackContext.Provider>
  );
}
