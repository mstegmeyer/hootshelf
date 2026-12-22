import { afterEach, expect, test, vi } from "vitest";

const setTimer = globalThis.setTimeout;

const audio = vi.hoisted(() => ({
  status: undefined as unknown as (status: object) => void,
  player: {
    addListener: (_: string, listener: (status: object) => void) => {
      audio.status = listener;
      return { remove: () => {} };
    },
    isLoaded: false,
    playing: false,
    currentTime: 0,
    replace: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    remove: vi.fn(),
    seekTo: vi.fn(async () => {}),
    setPlaybackRate: vi.fn(),
  },
}));

vi.mock("expo-audio", () => ({
  createAudioPlayer: () => audio.player,
  setAudioModeAsync: async () => {},
  setIsAudioActiveAsync: async () => {},
}));
vi.mock("../car/car-module.ts", () => ({
  hasCarAudioModule: () => true,
  nativeWait: (ms: number) => new Promise((done) => setTimer(done, ms)),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a track starts in the car while the iPhone is locked", async () => {
  // React Native's short timers stand still with the screen.
  vi.stubGlobal("setTimeout", () => 0);
  const { createEngine } = await import("./player-engine.ts");
  const engine = await createEngine(
    { onStatus: () => {}, onFinished: () => {} },
    { title: "", artist: "" },
    1,
  );

  engine.load("file:///0.mp3", { offset: 5000, play: true });
  // iOS reports a file on the phone as loaded at once, and only once.
  audio.player.isLoaded = true;
  audio.status({ isLoaded: true });

  await vi.waitFor(() => expect(audio.player.play).toHaveBeenCalledOnce());
  expect(audio.player.seekTo).toHaveBeenCalledWith(5);
});
