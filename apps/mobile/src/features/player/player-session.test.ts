import { createTestApp } from "@hootshelf/server/test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recordDownload } from "../../data/downloads.ts";
import type { LocalDb } from "../../data/schema.ts";
import {
  addAudiobooks,
  localCopy,
  ok,
  pullInto,
  signInAdmin,
  transport,
} from "../../data/test/fixture.ts";
import type { EngineStatus } from "./player-engine.ts";

// The audio and everything native is a stub; the local copy, the exchange of
// the places and the server are real.
const phone = vi.hoisted(() => ({
  db: undefined as unknown as LocalDb,
  session: { server: "http://server.test", token: "", user: { id: "" } },
  currentState: "active",
  nativeWait: undefined as ((ms: number) => Promise<void>) | undefined,
  appState: [] as ((state: string) => void)[],
  status: undefined as unknown as (status: EngineStatus) => void,
  engine: {
    load: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    setRate: vi.fn(),
    offset: () => 0,
    release: vi.fn(),
  },
}));

vi.mock("react-native", () => ({
  Alert: {},
  AppState: {
    get currentState() {
      return phone.currentState;
    },
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.appState.push(listener);
      return { remove: () => {} };
    },
  },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("../../local-db.ts", () => ({
  get localDb() {
    return phone.db;
  },
}));
vi.mock("../books/thumbnails.ts", () => ({ thumbnailFile: () => null }));
vi.mock("../downloads/files.ts", () => ({
  holdFile: () => () => {},
  trackUri: (_: string, track: { position: number }) =>
    `file:///${track.position}.mp3`,
}));
vi.mock("../quick-actions/quick-actions.ts", () => ({
  syncQuickActions: () => {},
}));
vi.mock("../widget/widget.ts", () => ({ syncWidget: () => {} }));
vi.mock("../sync/refresh.ts", () => ({ refresh: async () => {} }));
vi.mock("../session/session.ts", () => ({
  getSession: () => phone.session,
  onSessionChange: () => {},
  onSessionReset: () => {},
}));
vi.mock("../car/car-module.ts", () => ({
  nativeWait: (ms: number) => phone.nativeWait?.(ms) ?? null,
}));
vi.mock("./player-engine.ts", () => ({
  createEngine: async (handlers: { onStatus: typeof phone.status }) => {
    phone.status = handlers.onStatus;
    return phone.engine;
  },
}));

let player: typeof import("./player-session.ts");
let syncPositions: typeof import("../../data/positions.ts").syncPositions;

/** The audiobook of two and three seconds, on the phone and not yet opened. */
async function setup() {
  const app = createTestApp();
  const { admin } = await signInAdmin(app);
  const { api } = admin;
  const { only: bookId } = await addAudiobooks(app, { admin });
  const db = localCopy();
  await pullInto(db, api);
  const detail = await ok(api.books[":id"].$get({ param: { id: bookId } }));
  const fileId = detail.files[0]?.id ?? "";
  recordDownload(db, { bookId, fileId, format: "audio", how: "hand", size: 1 });
  phone.db = db;
  phone.session = {
    ...phone.session,
    token: admin.token,
    user: { id: admin.id },
  };
  const net = transport(app);
  vi.stubGlobal("fetch", net.fetch);

  const sync = () =>
    syncPositions(db, { baseUrl: phone.session.server, token: admin.token });
  return {
    net,
    sync,
    open: (from?: number) => player.openPlayer({ bookId, fileId, from }),
    /** Plays on to a time in the first track and pauses there. */
    pauseAt: async (offset: number) => {
      await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalled());
      phone.engine.play.mockClear();
      phone.status({ playing: true, buffering: false, offset });
      player.pausePlayer();
      await sync();
    },
    /** Another device of the same person saves its place. */
    listenElsewhere: (time: number) =>
      ok(
        api.reading.positions[":fileId"].$put({
          param: { fileId },
          json: {
            locator: String(time),
            fraction: time / 5000,
            reachedAt: Date.now(),
          },
        }),
      ),
    placeOnServer: async () => {
      await sync();
      const place = await ok(
        api.reading.positions[":fileId"].$get({ param: { fileId } }),
      );
      return Number(place.locator);
    },
  };
}

beforeEach(async () => {
  // The player remembers its last seek in the module.
  vi.resetModules();
  player = await import("./player-session.ts");
  ({ syncPositions } = await import("../../data/positions.ts"));
  vi.clearAllMocks();
  phone.appState = [];
  phone.currentState = "active";
  phone.nativeWait = undefined;
});

afterEach(() => {
  player.closePlayer();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a paused player leaves a place saved on another device alone", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  expect(await h.placeOnServer()).toBe(500);
  await h.listenElsewhere(1800);

  for (const listener of phone.appState) listener("background");
  expect(await h.placeOnServer()).toBe(1800);

  player.closePlayer();
  expect(await h.placeOnServer()).toBe(1800);
});

test("a status sent late after the pause is not a move", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  phone.status({ playing: false, buffering: false, offset: 730 });
  await h.listenElsewhere(1800);

  for (const listener of phone.appState) listener("background");
  expect(await h.placeOnServer()).toBe(1800);
});

test("a paused player saves the place it is moved to", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);

  player.seekTo(700);
  expect(await h.placeOnServer()).toBe(700);
});

test("Play goes on at a newer place from another device", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();

  player.playPlayer();
  expect(phone.engine.play).not.toHaveBeenCalled();
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith("file:///0.mp3", {
      offset: 1800,
      play: true,
    }),
  );
  expect(phone.engine.play).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({
    time: 1800,
    playing: true,
  });
});

test("opening an audiobook goes on at a newer place from another device", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  player.closePlayer();
  await h.sync();
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();

  await h.open();
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenLastCalledWith("file:///0.mp3", {
      offset: 1800,
      play: true,
    }),
  );
});

test("an audiobook opened and paused before the server answers saves nothing", async () => {
  const h = await setup();
  await h.listenElsewhere(1800);

  await h.open();
  player.pausePlayer();
  expect(await h.placeOnServer()).toBe(1800);
});

test("an audiobook opened at a chosen time plays from there", async () => {
  const h = await setup();
  await h.listenElsewhere(1800);

  await h.open(700);
  expect(phone.engine.load).toHaveBeenLastCalledWith("file:///0.mp3", {
    offset: 700,
    play: true,
  });
});

test("Play goes on from its own place when the server has no newer one", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  phone.engine.load.mockClear();

  player.playPlayer();
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledOnce());
  expect(phone.engine.load).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({ time: 500, playing: true });
});

test("Play does not wait long for a server that does not answer", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  h.net.fault = () => "hang";

  player.playPlayer();
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledOnce(), {
    timeout: 1500,
  });
  expect(player.getPlayerSession()).toMatchObject({ time: 500, playing: true });
});

test("in the car with the iPhone locked, Play does not wait long either", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  h.net.fault = () => "hang";
  const setTimer = globalThis.setTimeout;
  phone.nativeWait = (ms) => new Promise((done) => setTimer(done, ms));
  // React Native's short timers stand still with the screen.
  vi.stubGlobal("setTimeout", () => 0);

  player.playPlayer();
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledOnce(), {
    timeout: 1500,
  });
});

test("a pause or a seek while Play waits wins over the newer place", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();

  player.playPlayer();
  player.pausePlayer();
  await h.sync();
  expect(player.getPlayerSession()).toMatchObject({
    time: 500,
    playing: false,
  });
  expect(phone.engine.play).not.toHaveBeenCalled();

  player.playPlayer();
  player.seekTo(700);
  expect(phone.engine.play).toHaveBeenCalledOnce();
  expect(await h.placeOnServer()).toBe(700);
  expect(phone.engine.load).not.toHaveBeenCalled();
});

test("in the background of Android, Play starts at once and then moves to the newer place", async () => {
  vi.stubEnv("EXPO_OS", "android");
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();
  phone.currentState = "background";

  player.playPlayer();
  expect(phone.engine.play).toHaveBeenCalledOnce();
  phone.status({ playing: true, buffering: false, offset: 600 });
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith("file:///0.mp3", {
      offset: 1800,
      play: true,
    }),
  );
});

test("Play from outside, such as a headset's button, moves to the newer place too", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });

  phone.status({ playing: true, buffering: false, offset: 520 });
  phone.status({ playing: true, buffering: false, offset: 1020 });
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith("file:///0.mp3", {
      offset: 1800,
      play: true,
    }),
  );
  expect(await h.placeOnServer()).toBe(1800);
});

test("an answer after more than a second leaves a running play where it is", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();

  phone.status({ playing: true, buffering: false, offset: 520 });
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 1500 });
  await h.sync();
  phone.status({ playing: true, buffering: false, offset: 2000 });
  expect(phone.engine.load).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({ time: 2000 });
});

test("a pause from outside right after Play keeps the newer place", async () => {
  vi.stubEnv("EXPO_OS", "android");
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();
  phone.currentState = "background";

  player.playPlayer();
  phone.status({ playing: true, buffering: false, offset: 520 });
  phone.status({ playing: false, buffering: false, offset: 540 });
  expect(await h.placeOnServer()).toBe(1800);
  for (const listener of phone.appState) listener("background");
  expect(await h.placeOnServer()).toBe(1800);
  expect(phone.engine.load).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({ playing: false });
});

test("leaving the app while Play waits starts it and still moves to the newer place", async () => {
  const h = await setup();
  await h.listenElsewhere(1800);

  await h.open();
  phone.engine.load.mockClear();
  for (const listener of phone.appState) listener("background");
  expect(phone.engine.play).toHaveBeenCalledOnce();
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith("file:///0.mp3", {
      offset: 1800,
      play: true,
    }),
  );
  expect(await h.placeOnServer()).toBe(1800);
});

test("a sleep timer that ran out in the pause does not stop a play from outside", async () => {
  const h = await setup();
  await h.open();
  phone.status({ playing: true, buffering: false, offset: 300 });
  player.setSleep(15);
  await h.pauseAt(500);
  phone.engine.pause.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 20 * 60_000 });

  phone.status({ playing: true, buffering: false, offset: 520 });
  phone.status({ playing: true, buffering: false, offset: 1020 });
  expect(phone.engine.pause).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({ playing: true });
});

test("a jump to a bookmark keeps the way back until the next move", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(1500);

  player.jumpToMark(13_000);
  expect(player.getPlayerSession()).toMatchObject({
    time: 3000,
    backTo: 1500,
  });
  player.seekTo(0);
  expect(player.getPlayerSession()?.backTo).toBeNull();
});
