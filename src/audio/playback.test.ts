import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AudioSource } from "../data-model/audio.ts";
import { IDLE_PLAYBACK_STATE, PlaybackController } from "./playback.ts";

const m4a = (src: string): AudioSource => ({
  src,
  format: "m4a",
  mimeType: "audio/mp4",
});

/** Minimal stand-in for HTMLAudioElement driven by explicit events. */
class FakeAudio extends EventTarget {
  src = "";
  preload = "";
  currentTime = 0;
  duration = NaN;
  paused = true;
  ended = false;
  volume = 1;
  muted = false;
  loadCalls = 0;
  pauseCalls = 0;
  playImpl: (() => Promise<void>) | null = null;

  play = async (): Promise<void> => {
    if (this.playImpl) return this.playImpl();
    this.ended = false;
    this.paused = false;
  };

  pause = (): void => {
    this.pauseCalls++;
    this.paused = true;
  };

  load = (): void => {
    this.loadCalls++;
  };

  removeAttribute = (name: string): void => {
    if (name === "src") this.src = "";
  };

  emit(type: string): void {
    this.dispatchEvent(new Event(type));
  }
}

function setup(
  sources: readonly AudioSource[] = [m4a("/a.m4a")],
  options: { initialVolume?: number; initialMuted?: boolean } = {},
) {
  const audio = new FakeAudio();
  const controller = new PlaybackController({
    sources,
    createAudio: () => audio as unknown as HTMLAudioElement,
    ...options,
  });
  return { audio, controller };
}

const rejected = (name: string): Promise<never> => {
  const error = new Error(name);
  error.name = name;
  return Promise.reject(error);
};

describe("PlaybackController", () => {
  it("initialises the element and loads the first source", () => {
    const { audio, controller } = setup();
    const state = controller.getSnapshot();
    assert.equal(audio.src, "/a.m4a");
    assert.equal(audio.preload, "metadata");
    assert.equal(state.status, "loading");
    assert.equal(state.sourceIndex, 0);
    assert.equal(state.durationMs, null);
    assert.equal(state.error, null);
  });

  it("exposes an idle snapshot for SSR before any controller exists", () => {
    assert.equal(IDLE_PLAYBACK_STATE.status, "idle");
    assert.equal(IDLE_PLAYBACK_STATE.durationMs, null);
  });

  it("reports an error when no source is available", () => {
    const { audio, controller } = setup([]);
    const state = controller.getSnapshot();
    assert.equal(state.status, "error");
    assert.equal(state.error?.code, "no_sources");
    assert.equal(audio.src, "");
  });

  it("reads duration from metadata and settles to paused", () => {
    const { audio, controller } = setup();
    audio.duration = 368.1;
    audio.emit("loadedmetadata");
    const state = controller.getSnapshot();
    assert.equal(state.durationMs, 368100);
    assert.equal(state.status, "paused");
  });

  it("treats non-finite durations as unknown", () => {
    const { audio, controller } = setup();
    audio.duration = Infinity;
    audio.emit("durationchange");
    assert.equal(controller.getSnapshot().durationMs, null);
  });

  it("plays, buffers while waiting and resumes on playing", async () => {
    const { audio, controller } = setup();
    audio.duration = 10;
    audio.emit("loadedmetadata");

    await controller.play();
    assert.equal(audio.paused, false);
    assert.equal(controller.getSnapshot().status, "playing");

    audio.emit("waiting");
    assert.equal(controller.getSnapshot().status, "loading");

    audio.emit("playing");
    assert.equal(controller.getSnapshot().status, "playing");
  });

  it("pauses and reacts to external pause events only while playing", async () => {
    const { audio, controller } = setup();
    await controller.play();

    // External pause (e.g. OS media controls).
    audio.paused = true;
    audio.emit("pause");
    assert.equal(controller.getSnapshot().status, "paused");

    // Stale pause while loading after a source switch is ignored.
    audio.emit("pause");
    assert.equal(controller.getSnapshot().status, "paused");

    controller.pause();
    assert.equal(audio.paused, true);
    assert.equal(controller.getSnapshot().status, "paused");
  });

  it("does not report AbortError as an error", async () => {
    const { audio, controller } = setup();
    audio.playImpl = () => rejected("AbortError");
    await controller.play();
    const state = controller.getSnapshot();
    assert.equal(state.error, null);
    assert.equal(state.status, "loading");
  });

  it("maps autoplay blocking to a recoverable play_blocked error", async () => {
    const { audio, controller } = setup();
    audio.playImpl = () => rejected("NotAllowedError");
    await controller.play();

    let state = controller.getSnapshot();
    assert.equal(state.status, "paused");
    assert.equal(state.error?.code, "play_blocked");
    assert.match(state.error?.message ?? "", /Premi play/);

    audio.playImpl = null;
    await controller.play();
    state = controller.getSnapshot();
    assert.equal(state.error, null);
    assert.equal(state.status, "playing");
  });

  it("maps other play failures to a media error", async () => {
    const { audio, controller } = setup();
    audio.playImpl = () => rejected("NotSupportedError");
    await controller.play();
    const state = controller.getSnapshot();
    assert.equal(state.status, "error");
    assert.equal(state.error?.code, "media");
    // Media errors are not retried by play().
    audio.playImpl = null;
    await controller.play();
    assert.equal(controller.getSnapshot().status, "error");
  });

  it("toggles between play and pause", async () => {
    const { audio, controller } = setup();
    await controller.toggle();
    assert.equal(controller.getSnapshot().status, "playing");
    await controller.toggle();
    assert.equal(audio.paused, true);
    assert.equal(controller.getSnapshot().status, "paused");
  });

  it("clamps seeks to [0, duration] and converts to seconds", () => {
    const { audio, controller } = setup();
    audio.duration = 10;
    audio.emit("loadedmetadata");

    controller.seekTo(3500.4);
    assert.equal(audio.currentTime, 3.5);
    assert.equal(controller.getSnapshot().currentTimeMs, 3500);

    controller.seekTo(99_000);
    assert.equal(controller.getSnapshot().currentTimeMs, 10_000);
    assert.equal(audio.currentTime, 10);

    controller.seekTo(-500);
    assert.equal(controller.getSnapshot().currentTimeMs, 0);

    controller.seekTo(Number.NaN);
    assert.equal(controller.getSnapshot().currentTimeMs, 0);
  });

  it("syncs current time from timeupdate and seeked events", () => {
    const { audio, controller } = setup();
    audio.currentTime = 4.2;
    audio.emit("timeupdate");
    assert.equal(controller.getSnapshot().currentTimeMs, 4200);

    controller.seekTo(1000);
    // Browser reports where playback actually landed (e.g. keyframe seek).
    audio.currentTime = 7;
    audio.emit("seeked");
    assert.equal(controller.getSnapshot().currentTimeMs, 7000);
  });

  it("enters ended, returns to pause when seeking back, and replays from zero", async () => {
    const { audio, controller } = setup();
    audio.duration = 10;
    audio.emit("loadedmetadata");
    await controller.play();

    audio.currentTime = 10;
    audio.paused = true;
    audio.ended = true;
    audio.emit("ended");
    let state = controller.getSnapshot();
    assert.equal(state.status, "ended");
    assert.equal(state.currentTimeMs, 10_000);

    controller.seekTo(4000);
    state = controller.getSnapshot();
    assert.equal(state.status, "paused");
    assert.equal(state.currentTimeMs, 4000);

    // Ended again, then play(): restarts at zero.
    audio.ended = true;
    audio.currentTime = 10;
    audio.emit("ended");
    audio.playImpl = async () => {
      audio.ended = false;
      audio.paused = false;
    };
    await controller.play();
    assert.equal(audio.currentTime, 0);
    assert.equal(controller.getSnapshot().status, "playing");
  });

  it("falls back through sources in order and fails after the last one", () => {
    const sources = [m4a("/a.m4a"), m4a("/b.m4a")];
    const { audio, controller } = setup(sources);

    audio.emit("error");
    let state = controller.getSnapshot();
    assert.equal(state.sourceIndex, 1);
    assert.equal(audio.src, "/b.m4a");
    assert.equal(state.status, "loading");
    assert.equal(state.error, null);

    audio.emit("error");
    state = controller.getSnapshot();
    assert.equal(state.status, "error");
    assert.equal(state.error?.code, "media");
    assert.equal(state.sourceIndex, 1);
  });

  it("handles source changes without leaking previous state", async () => {
    const { audio, controller } = setup();
    audio.duration = 10;
    audio.emit("loadedmetadata");
    audio.currentTime = 5;
    audio.emit("timeupdate");
    await controller.play();
    controller.setVolume(0.4);
    controller.setMuted(true);

    const pauseCallsBefore = audio.pauseCalls;
    controller.setSources([m4a("/other.m4a")]);
    let state = controller.getSnapshot();
    assert.ok(audio.pauseCalls > pauseCallsBefore);
    assert.equal(audio.src, "/other.m4a");
    assert.equal(state.status, "loading");
    assert.equal(state.currentTimeMs, 0);
    assert.equal(state.durationMs, null);
    assert.equal(state.sourceIndex, 0);
    assert.equal(state.error, null);
    assert.equal(state.volume, 0.4);
    assert.equal(state.muted, true);

    controller.setSources([]);
    state = controller.getSnapshot();
    assert.equal(state.status, "error");
    assert.equal(state.error?.code, "no_sources");
    assert.equal(audio.src, "");
  });

  it("clamps volume, toggles mute and follows volumechange", () => {
    const { audio, controller } = setup();

    controller.setVolume(2);
    assert.equal(controller.getSnapshot().volume, 1);
    assert.equal(audio.volume, 1);

    controller.setVolume(-1);
    assert.equal(controller.getSnapshot().volume, 0);

    controller.setVolume(Number.NaN);
    assert.equal(controller.getSnapshot().volume, 0);

    controller.toggleMute();
    assert.equal(audio.muted, true);
    assert.equal(controller.getSnapshot().muted, true);

    audio.volume = 0.7;
    audio.muted = false;
    audio.emit("volumechange");
    assert.equal(controller.getSnapshot().volume, 0.7);
    assert.equal(controller.getSnapshot().muted, false);
  });

  it("notifies subscribers only on state changes", async () => {
    const { controller } = setup();
    const seen: string[] = [];
    const unsubscribe = controller.subscribe(() => {
      seen.push(controller.getSnapshot().status);
    });

    controller.setVolume(0.5);
    controller.setVolume(0.5);
    assert.equal(seen.length, 1);

    await controller.play();
    assert.equal(seen.length, 2);

    unsubscribe();
    controller.pause();
    assert.equal(seen.length, 2);
  });

  it("cleans up listeners and the element on dispose", async () => {
    const { audio, controller } = setup();
    const pauseCallsBefore = audio.pauseCalls;
    const snapshot = controller.getSnapshot();

    controller.dispose();
    assert.ok(audio.pauseCalls > pauseCallsBefore);
    assert.equal(audio.src, "");

    // Late events must not touch state or listeners.
    let called = 0;
    controller.subscribe(() => {
      called++;
    });
    audio.emit("loadedmetadata");
    audio.emit("timeupdate");
    await controller.play();
    await controller.toggle();
    controller.seekTo(1000);
    controller.setVolume(0.2);
    controller.setSources([m4a("/late.m4a")]);

    assert.equal(controller.getSnapshot(), snapshot);
    assert.equal(called, 0);
    assert.equal(audio.src, "");
  });

  it("clears a play_blocked error when playback actually starts", async () => {
    const { audio, controller } = setup();
    audio.playImpl = () => rejected("NotAllowedError");
    await controller.play();
    assert.equal(controller.getSnapshot().error?.code, "play_blocked");

    // External/native "playing" (e.g. OS media controls) supersedes it.
    audio.paused = false;
    audio.emit("playing");
    const state = controller.getSnapshot();
    assert.equal(state.status, "playing");
    assert.equal(state.error, null);
  });

  it("does not seek after a fatal media error or with no sources", () => {
    const { audio, controller } = setup();
    audio.duration = 10;
    audio.emit("loadedmetadata");
    audio.currentTime = 5;
    audio.emit("timeupdate");
    assert.equal(controller.getSnapshot().currentTimeMs, 5000);

    // Single source fails -> fatal media error; seeking must be ignored so
    // paragraph clicks cannot move a position the slider cannot move.
    audio.emit("error");
    assert.equal(controller.getSnapshot().status, "error");
    assert.equal(controller.getSnapshot().error?.code, "media");
    controller.seekTo(8000);
    assert.equal(controller.getSnapshot().currentTimeMs, 5000);
    assert.equal(audio.currentTime, 5);

    const empty = setup([]);
    empty.controller.seekTo(1000);
    assert.equal(empty.controller.getSnapshot().currentTimeMs, 0);
    assert.equal(empty.controller.getSnapshot().error?.code, "no_sources");
  });

  it("keeps no_sources when a stale error arrives after setSources([])", () => {
    const { audio, controller } = setup();
    controller.setSources([]);
    assert.equal(controller.getSnapshot().error?.code, "no_sources");

    // Unloading the element can still fire "error" asynchronously; it must
    // not downgrade the state to a media failure.
    audio.emit("error");
    let state = controller.getSnapshot();
    assert.equal(state.status, "error");
    assert.equal(state.error?.code, "no_sources");
    assert.equal(state.sourceIndex, 0);

    // Recovering with real sources still works afterwards.
    controller.setSources([m4a("/recovered.m4a")]);
    state = controller.getSnapshot();
    assert.equal(state.status, "loading");
    assert.equal(state.error, null);
    assert.equal(audio.src, "/recovered.m4a");
  });

  it("is idempotent on dispose", () => {
    const { audio, controller } = setup();
    controller.dispose();
    const snapshot = controller.getSnapshot();
    controller.dispose();
    assert.equal(controller.getSnapshot(), snapshot);
    assert.equal(audio.src, "");
  });
});
