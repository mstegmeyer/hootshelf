import { afterEach, expect, test, vi } from "vitest";

const setTimer = globalThis.setTimeout;

const audio = vi.hoisted(() => ({
  status: undefined as unknown as (status: object) => void,
  silentPause: undefined as unknown as () => void,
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
    volume: 1,
  },
}));

vi.mock("expo-audio", () => ({
  createAudioPlayer: () => audio.player,
  setAudioModeAsync: async () => {},
  setIsAudioActiveAsync: async () => {},
}));
vi.mock("../car/car-module.ts", () => ({
  hasCarAudioModule: () => true,
  onSilentPause: (_: object, listener: () => void) => {
    audio.silentPause = listener;
    return () => {};
  },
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
    {
      onStatus: () => {},
      onFinished: () => {},
      onFailed: () => {},
      onSilentPause: () => {},
    },
    { title: "", artist: "", skipBack: 15, skipForward: 30 },
    1,
  );

  engine.load({ uri: "file:///0.mp3" }, { offset: 5000, play: true });
  // iOS reports a file on the phone as loaded at once, and only once.
  audio.player.isLoaded = true;
  audio.status({ isLoaded: true });

  await vi.waitFor(() => expect(audio.player.play).toHaveBeenCalledOnce());
  expect(audio.player.seekTo).toHaveBeenCalledWith(5);
});

test("a track that fails is reported once, and nothing after it until it plays or is loaded again", async () => {
  const { createEngine } = await import("./player-engine.ts");
  const onStatus = vi.fn();
  const onFailed = vi.fn();
  const onSilentPause = vi.fn();
  const engine = await createEngine(
    { onStatus, onFinished: () => {}, onFailed, onSilentPause },
    { title: "", artist: "", skipBack: 15, skipForward: 30 },
    1,
  );
  const source = {
    uri: "https://books.test/0",
    headers: { Authorization: "Bearer secret" },
  };
  engine.load(source, { offset: 0, play: true });
  expect(audio.player.replace).toHaveBeenLastCalledWith(source);
  // Android tells of the error once and is idle from then on.
  audio.status({ error: "Source error", playing: false });
  audio.status({ error: null, playing: false });
  expect(onFailed).toHaveBeenCalledOnce();
  expect(onStatus).not.toHaveBeenCalled();
  audio.silentPause();
  expect(onSilentPause).toHaveBeenCalledOnce();

  // A headset's button makes Android load it again by itself.
  audio.status({ error: null, playing: true, currentTime: 0 });
  expect(onStatus).toHaveBeenCalledOnce();

  audio.player.play.mockClear();
  audio.player.isLoaded = true;
  engine.load(source, { offset: 0, play: true });
  // Loading pauses the player itself.
  audio.silentPause();
  expect(onSilentPause).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(audio.player.play).toHaveBeenCalledOnce());
});

test("the volume is set only when it changes, or another app's sound is not turned down for", async () => {
  const { createEngine } = await import("./player-engine.ts");
  const engine = await createEngine(
    {
      onStatus: () => {},
      onFinished: () => {},
      onFailed: () => {},
      onSilentPause: () => {},
    },
    { title: "", artist: "", skipBack: 15, skipForward: 30 },
    1,
  );
  engine.setVolume(0.5);
  expect(audio.player.volume).toBe(0.5);
  engine.setVolume(1);
  // Android turns it down by itself.
  audio.player.volume = 0.25;
  engine.setVolume(1);
  expect(audio.player.volume).toBe(0.25);
});
