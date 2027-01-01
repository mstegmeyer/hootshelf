import { type SleepChoice, toIsoDate, trackAt } from "@hootshelf/core";
import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recordDownload } from "../../data/downloads.ts";
import { playerSettings } from "../../data/player-settings.ts";
import { positionToOpen } from "../../data/positions.ts";
import { getMyReading } from "../../data/reading.ts";
import {
  audioChapter,
  audioTrack,
  book,
  type LocalDb,
} from "../../data/schema.ts";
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
  session: {
    server: "http://server.test",
    token: "" as string | null,
    user: { id: "" },
  },
  sessionChanged: undefined as unknown as () => void,
  downloadWhileListening: vi.fn(async (_: object, _again: boolean) => true),
  downloadAutomatically: vi.fn(async (_userId: string) => {}),
  letGoOfFile: vi.fn(),
  currentState: "active",
  nativeWait: undefined as ((ms: number) => Promise<void>) | undefined,
  appState: [] as ((state: string) => void)[],
  status: undefined as unknown as (status: EngineStatus) => void,
  finish: undefined as unknown as () => void,
  fail: undefined as unknown as () => void,
  silentPause: undefined as unknown as () => void,
  engine: {
    load: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    setRate: vi.fn(),
    setVolume: vi.fn(),
    offset: () => 0,
    release: vi.fn(),
  },
  vibrate: vi.fn(),
  stayAwake: vi.fn(),
  /** What a shake calls while the sensor is in use. */
  shake: null as (() => void) | null,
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
  Vibration: { vibrate: phone.vibrate },
}));
vi.mock("./shaking.ts", () => ({
  onShake: (listener: () => void) => {
    phone.shake = listener;
    return () => {
      phone.shake = null;
    };
  },
  stayAwake: phone.stayAwake,
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("../../local-db.ts", () => ({
  get localDb() {
    return phone.db;
  },
}));
vi.mock("../books/thumbnails.ts", () => ({ thumbnailFile: () => null }));
vi.mock("../downloads/files.ts", () => ({
  holdFile: () => phone.letGoOfFile,
  trackUri: (_: string, track: { position: number }) =>
    `file:///${track.position}.mp3`,
}));
vi.mock("../downloads/downloads.ts", () => ({
  downloadWhileListening: phone.downloadWhileListening,
  downloadAutomatically: phone.downloadAutomatically,
}));
vi.mock("../quick-actions/quick-actions.ts", () => ({
  syncQuickActions: () => {},
}));
vi.mock("../widget/widget.ts", () => ({ syncWidget: () => {} }));
vi.mock("../sync/refresh.ts", () => ({ refresh: async () => {} }));
vi.mock("../session/session.ts", () => ({
  getSession: () => phone.session,
  onSessionChange: (listener: () => void) => {
    phone.sessionChanged = listener;
  },
  onSessionReset: () => {},
  sessionExpired: () => {
    phone.session = { ...phone.session, token: null };
    phone.sessionChanged();
  },
}));
vi.mock("../car/car-module.ts", () => ({
  nativeWait: (ms: number) => phone.nativeWait?.(ms) ?? null,
}));
vi.mock("./player-engine.ts", () => ({
  createEngine: async (handlers: {
    onStatus: typeof phone.status;
    onFinished: () => void;
    onFailed: () => void;
    onSilentPause: () => void;
  }) => {
    phone.status = handlers.onStatus;
    phone.finish = handlers.onFinished;
    phone.fail = handlers.onFailed;
    phone.silentPause = handlers.onSilentPause;
    return phone.engine;
  },
}));

let player: typeof import("./player-session.ts");
let syncPositions: typeof import("../../data/positions.ts").syncPositions;
let declineDownload: typeof import("../../data/downloads.ts").declineDownload;
let changePlayerSettings: typeof import("./settings.ts").changePlayerSettings;

const copy = (position: number) => ({
  from: "device",
  uri: `file:///${position}.mp3`,
});

/** The audiobook of two and three seconds, on the phone unless `streams`, and not yet opened. */
async function setup({ streams = false } = {}) {
  const app = createTestApp();
  const { admin } = await signInAdmin(app);
  const { api } = admin;
  const { only: bookId } = await addAudiobooks(app, { admin });
  const db = localCopy();
  await pullInto(db, api);
  const detail = await ok(api.books[":id"].$get({ param: { id: bookId } }));
  const fileId = detail.files[0]?.id ?? "";
  const file = { bookId, fileId, format: "audio" as const, size: 1 };
  if (!streams) recordDownload(db, { ...file, how: "hand" });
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
    file,
    db,
    admin,
    fromServer: (position: number) => ({
      from: "server",
      uri: `http://server.test/api/v1/files/${fileId}/tracks/${position}`,
      headers: { Authorization: `Bearer ${admin.token}` },
    }),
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
            fraction: Math.min(1, time / 5000),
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

const pass = (ms: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });

beforeEach(async () => {
  // The player remembers its last seek in the module.
  vi.resetModules();
  player = await import("./player-session.ts");
  ({ syncPositions } = await import("../../data/positions.ts"));
  ({ declineDownload } = await import("../../data/downloads.ts"));
  ({ changePlayerSettings } = await import("./settings.ts"));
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

test("closing the player fetches a replaced audiobook that waited for it", async () => {
  const h = await setup();
  await h.open();
  expect(phone.downloadAutomatically).not.toHaveBeenCalled();

  player.closePlayer();
  expect(phone.downloadAutomatically).toHaveBeenCalledExactlyOnceWith(
    h.admin.id,
  );
  expect(phone.letGoOfFile).toHaveBeenCalledBefore(phone.downloadAutomatically);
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
    expect(phone.engine.load).toHaveBeenCalledWith(copy(0), {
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
    expect(phone.engine.load).toHaveBeenLastCalledWith(copy(0), {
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
  expect(phone.engine.load).toHaveBeenLastCalledWith(copy(0), {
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
    expect(phone.engine.load).toHaveBeenCalledWith(copy(0), {
      offset: 1800,
      play: true,
    }),
  );
});

test("Play from outside, such as a headset's button, moves to the newer place too", async () => {
  const h = await setup();
  await h.open();
  await h.pauseAt(500);
  pass(60_000);
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();

  phone.status({ playing: true, buffering: false, offset: 520 });
  phone.status({ playing: true, buffering: false, offset: 1020 });
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith(copy(0), {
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
    expect(phone.engine.load).toHaveBeenCalledWith(copy(0), {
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

test("a sleep timer that ran out in the pause does not stop a play from a chosen line", async () => {
  const h = await setup();
  await h.open();
  phone.status({ playing: true, buffering: false, offset: 300 });
  player.setSleep(15);
  await h.pauseAt(500);
  phone.engine.pause.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 20 * 60_000 });

  player.playPlayer();
  player.jumpToMark(1000, 0);
  expect(player.getPlayerSession()).toMatchObject({ sleep: null });
  phone.status({ playing: true, buffering: false, offset: 1020 });
  expect(phone.engine.pause).not.toHaveBeenCalled();
  expect(player.getPlayerSession()).toMatchObject({ playing: true });
});

test("a changed speed is heard at once", async () => {
  const h = await setup();
  await h.open();
  changePlayerSettings({ rate: 1.5 });
  expect(phone.engine.setRate).toHaveBeenCalledExactlyOnceWith(1.5);
  expect(player.getPlayerSession()).toMatchObject({ rate: 1.5 });
  changePlayerSettings({ skipBack: 10 });
  expect(phone.engine.setRate).toHaveBeenCalledOnce();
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
  player.jumpToMark(2000, 0);
  expect(player.getPlayerSession()).toMatchObject({
    time: 2000,
    backTo: 1500,
  });
  player.seekTo(0);
  expect(player.getPlayerSession()?.backTo).toBeNull();
});

/** Streams the audiobook up to 1.2 seconds; the waits for the next look at it are ended by `look`. */
async function streaming() {
  const waits: { ms: number; end: () => void }[] = [];
  phone.nativeWait = (ms) =>
    new Promise((end) => {
      waits.push({ ms, end });
    });
  const h = await setup({ streams: true });
  await h.open(200);
  phone.status({ playing: true, buffering: false, offset: 700 });
  phone.status({ playing: true, buffering: false, offset: 1200 });
  phone.engine.load.mockClear();
  return {
    ...h,
    looks: () => waits.length,
    look: () => {
      const wait = waits.at(-1);
      vi.useFakeTimers({
        toFake: ["Date"],
        now: Date.now() + (wait?.ms ?? 0),
      });
      wait?.end();
    },
    waitFor: (change: object) =>
      vi.waitFor(() => expect(player.getPlayerSession()).toMatchObject(change)),
    loads: (source: object, offset: number) =>
      vi.waitFor(() =>
        expect(phone.engine.load).toHaveBeenLastCalledWith(source, {
          offset,
          play: true,
        }),
      ),
  };
}

test("an audiobook that is not on the phone plays from the server and is fetched once", async () => {
  const h = await setup({ streams: true });
  await h.open(700);
  expect(phone.engine.load).toHaveBeenLastCalledWith(h.fromServer(0), {
    offset: 700,
    play: true,
  });
  phone.finish();
  expect(phone.engine.load).toHaveBeenLastCalledWith(h.fromServer(1), {
    offset: 0,
    play: true,
  });
  expect(phone.downloadWhileListening).toHaveBeenCalledOnce();
  expect(phone.downloadWhileListening.mock.calls[0]?.[0]).toMatchObject({
    fileId: h.file.fileId,
    bookId: h.file.bookId,
    format: "audio",
  });
});

test("a fetch that the network did not allow is tried again at the next track and the next Play", async () => {
  phone.downloadWhileListening.mockResolvedValueOnce(false);
  phone.downloadWhileListening.mockResolvedValueOnce(false);
  const h = await setup({ streams: true });
  await h.open(200);
  const tries = () =>
    phone.downloadWhileListening.mock.calls.map(([, again]) => again);
  expect(tries()).toEqual([false]);

  phone.finish();
  expect(tries()).toEqual([false, true]);
  await Promise.resolve();
  phone.status({ playing: true, buffering: false, offset: 500 });
  player.pausePlayer();
  player.playPlayer();
  await vi.waitFor(() => expect(tries()).toEqual([false, true, true]));

  player.pausePlayer();
  player.playPlayer();
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledTimes(2));
  expect(tries()).toHaveLength(3);
});

test("one that comes back paused after a restart loads nothing from the server until Play", async () => {
  const h = await setup({ streams: true });
  await player.openPlayer({ ...h.file, autoplay: false });
  player.seekTo(700);
  expect(phone.engine.load).not.toHaveBeenCalled();
  expect(phone.downloadWhileListening).not.toHaveBeenCalled();

  player.playPlayer();
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenLastCalledWith(h.fromServer(0), {
      offset: 700,
      play: true,
    }),
  );
});

test("Play from outside with nothing loaded plays from the place, not the next track", async () => {
  const h = await setup({ streams: true });
  await player.openPlayer({ ...h.file, autoplay: false });
  player.seekTo(700);

  // What Android makes of a headset's button then.
  phone.finish();
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledExactlyOnceWith(h.fromServer(0), {
      offset: 700,
      play: true,
    }),
  );
});

test("the copy that lands meanwhile plays from the next track on", async () => {
  const h = await streaming();
  recordDownload(h.db, { ...h.file, how: "auto" });
  expect(phone.engine.load).not.toHaveBeenCalled();
  phone.finish();
  expect(phone.engine.load).toHaveBeenLastCalledWith(copy(1), {
    offset: 0,
    play: true,
  });
});

test("the copy that lands meanwhile plays after a pause, at the same place", async () => {
  const h = await streaming();
  recordDownload(h.db, { ...h.file, how: "auto" });
  player.pausePlayer();
  player.playPlayer();
  await h.loads(copy(0), 1200);
});

test("removing the copy while it plays goes on from the server, without fetching it again", async () => {
  const h = await setup();
  await h.open(200);
  phone.status({ playing: true, buffering: false, offset: 700 });

  declineDownload(h.db, h.file);
  expect(phone.engine.load).toHaveBeenLastCalledWith(h.fromServer(0), {
    offset: 700,
    play: true,
  });
  expect(player.getPlayerSession()).toMatchObject({ time: 700, playing: true });
  expect(phone.downloadWhileListening).not.toHaveBeenCalled();
});

test("Play from outside after the copy was removed in a pause goes on from the server", async () => {
  const h = await setup();
  await h.open(200);
  phone.status({ playing: true, buffering: false, offset: 700 });
  player.pausePlayer();
  declineDownload(h.db, h.file);
  phone.engine.load.mockClear();

  // The system still has the old file open.
  phone.status({ playing: true, buffering: false, offset: 750 });
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledWith(h.fromServer(0), {
      offset: 700,
      play: true,
    }),
  );
  expect(player.getPlayerSession()).toMatchObject({ playing: true });
});

test("a lost connection waits at the same place and goes on by itself", async () => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  h.look();
  await h.waitFor({ waiting: true, playing: true, time: 1200 });
  expect(phone.engine.load).not.toHaveBeenCalled();

  h.net.fault = () => undefined;
  await vi.waitFor(() => {
    h.look();
    expect(phone.engine.load).toHaveBeenCalled();
  });
  await h.loads(h.fromServer(0), 1200);
  await h.waitFor({ waiting: true });
  phone.status({ playing: true, buffering: false, offset: 1210 });
  await h.waitFor({ waiting: true });
  phone.status({ playing: true, buffering: false, offset: 1710 });
  await h.waitFor({ waiting: false, playing: true, time: 1710 });
});

test("iOS reports no stall: a stream that stands still is asked to play again", async () => {
  const h = await streaming();
  phone.engine.play.mockClear();
  h.look();
  await h.waitFor({ waiting: true, playing: true, time: 1200 });
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledOnce());
  expect(phone.engine.load).not.toHaveBeenCalled();
});

test("a stream that moves is left alone", async () => {
  const h = await streaming();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 1500 });
  phone.status({ playing: true, buffering: false, offset: 1700 });
  phone.engine.play.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 1500 });
  h.look();
  await new Promise((done) => setTimeout(done, 20));
  expect(player.getPlayerSession()).toMatchObject({ waiting: false });
  expect(phone.engine.play).not.toHaveBeenCalled();
});

test.each([
  ["Pause", () => player.pausePlayer()],
  ["a headset's button", () => phone.silentPause()],
])("%s while it waits stops the waiting", async (_, pause) => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  h.look();
  await h.waitFor({ waiting: true });

  pause();
  expect(player.getPlayerSession()).toMatchObject({
    waiting: false,
    playing: false,
    time: 1200,
  });
  h.net.fault = () => undefined;
  h.look();
  await new Promise((done) => setTimeout(done, 20));
  expect(phone.engine.load).not.toHaveBeenCalled();
});

test("a waiting player leaves a newer place from another device alone, and goes on there", async () => {
  const h = await streaming();
  phone.fail();
  h.net.fault = () => "fail";
  h.look();
  await h.waitFor({ waiting: true });
  h.net.fault = () => undefined;
  await h.sync();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
  await h.listenElsewhere(1800);
  pass(60_000);

  for (const listener of phone.appState) listener("background");
  expect(await h.placeOnServer()).toBe(1800);
  await vi.waitFor(() => {
    h.look();
    expect(phone.engine.load).toHaveBeenCalled();
  });
  await h.loads(h.fromServer(0), 1800);
  expect(await h.placeOnServer()).toBe(1800);
});

test("a play that is never heard saves no place and logs no progress", async () => {
  const h = await setup({ streams: true });
  h.net.fault = () => "fail";
  await h.open(700);
  phone.fail();
  player.pausePlayer();
  for (const listener of phone.appState) listener("background");
  player.closePlayer();
  expect(positionToOpen(h.db, h.file.fileId)).toBe(null);
});

test("only the time heard before the connection went is logged", async () => {
  const h = await streaming();
  const { bookId } = h.file;
  await ok(
    h.admin.api.reading.books[":bookId"].$put({
      param: { bookId },
      json: { status: "reading", date: toIsoDate(new Date()) },
    }),
  );
  await pullInto(h.db, h.admin.api);
  const logged = () => getMyReading(h.db, h.admin.id, bookId)?.current?.time;
  h.net.fault = () => "fail";
  phone.fail();
  h.look();
  await h.waitFor({ waiting: true });
  expect(logged()).toBe(1200);

  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 10 * 60_000 });
  player.pausePlayer();
  expect(logged()).toBe(1200);
});

test("a refused session pauses the player, and Play goes on with the new one", async () => {
  const h = await streaming();
  phone.session = { ...phone.session, token: "expired" };
  phone.fail();
  h.look();
  await h.waitFor({ playing: false, waiting: false, failed: false });
  expect(phone.session.token).toBe(null);

  phone.session = { ...phone.session, token: h.admin.token };
  player.playPlayer();
  await h.loads(h.fromServer(0), 1200);
});

test("a track that is gone from the server cannot be played", async () => {
  const h = await streaming();
  phone.fail();
  h.net.fault = (request) =>
    request.url.includes("/tracks/") ? 404 : undefined;
  h.look();
  await h.waitFor({ failed: true, playing: false, waiting: false });
});

test("a track that the server has but that never plays is given up", async () => {
  const h = await streaming();
  for (let load = 1; load <= 3; load++) {
    phone.fail();
    h.look();
    await vi.waitFor(() =>
      expect(phone.engine.load).toHaveBeenCalledTimes(load),
    );
  }
  phone.fail();
  h.look();
  await h.waitFor({ failed: true, playing: false });
  expect(phone.engine.load).toHaveBeenCalledTimes(3);
});

/** Looks, as time passes, until it waits for `minutes` or no longer. */
async function waitOut(
  h: Awaited<ReturnType<typeof streaming>>,
  minutes: number,
) {
  const end = Date.now() + minutes * 60_000;
  while (Date.now() < end && player.getPlayerSession()?.playing) {
    const looked = h.looks();
    h.look();
    await vi.waitFor(() =>
      expect(h.looks() > looked || !player.getPlayerSession()?.playing).toBe(
        true,
      ),
    );
  }
}

test("ten minutes without a sound end the waiting as a pause does", async () => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  await waitOut(h, 9);
  expect(player.getPlayerSession()).toMatchObject({ waiting: true });
  await waitOut(h, 2);
  expect(player.getPlayerSession()).toMatchObject({
    playing: false,
    waiting: false,
    failed: false,
    time: 1200,
  });

  // A pause of ten minutes by now, so Play goes back to the chapter's start.
  h.net.fault = () => undefined;
  player.playPlayer();
  await h.loads(h.fromServer(0), 0);
});

test("the server coming back after ten minutes does not start it", async () => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  h.look();
  await h.waitFor({ waiting: true });

  // The system held the app back meanwhile.
  h.net.fault = () => undefined;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60 * 60_000 });
  h.look();
  await h.waitFor({ playing: false, waiting: false });
  expect(phone.engine.load).not.toHaveBeenCalled();
});

test("a sound in between starts the ten minutes anew", async () => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  await waitOut(h, 8);
  h.net.fault = () => undefined;
  h.look();
  await h.loads(h.fromServer(0), 1200);
  phone.status({ playing: true, buffering: false, offset: 1700 });
  await h.waitFor({ waiting: false, playing: true });

  h.net.fault = () => "fail";
  phone.fail();
  await waitOut(h, 8);
  expect(player.getPlayerSession()).toMatchObject({
    playing: true,
    waiting: true,
  });
});

test("a sleep timer that runs out while it waits ends the waiting", async () => {
  const h = await streaming();
  h.net.fault = () => "fail";
  phone.fail();
  h.look();
  await h.waitFor({ waiting: true });
  player.setSleep(15);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 20 * 60_000 });
  await vi.waitFor(() => {
    h.look();
    expect(player.getPlayerSession()).toMatchObject({
      playing: false,
      waiting: false,
      sleep: null,
    });
  });
});

const second = 1000;
const minute = 60 * second;
const day = 24 * 60 * minute;

/**
 * An audiobook of 100 and 200 seconds with chapters at 0:00, 1:00 and 2:30,
 * heard up to `time` and paused there.
 */
async function pausedAt(time: number, options: { streams?: boolean } = {}) {
  const h = await setup(options);
  for (const [position, duration] of [100_000, 200_000].entries()) {
    h.db
      .update(audioTrack)
      .set({ duration })
      .where(eq(audioTrack.position, position))
      .run();
  }
  h.db.delete(audioChapter).run();
  for (const [position, start] of [0, 60_000, 150_000].entries()) {
    h.db
      .insert(audioChapter)
      .values({
        id: `c${position}`,
        fileId: h.file.fileId,
        position,
        title: "",
        start,
      })
      .run();
  }
  await h.open(time - second);
  const line = player.getPlayerSession()?.line;
  const offsetOf = (at: number) => (line ? trackAt(line, at).offset : 0);
  /** The audio reaches a time in the track it plays. */
  const reach = (at: number) => {
    // Past the moment after a seek in which reports are not trusted.
    pass(1500);
    phone.status({ playing: true, buffering: false, offset: offsetOf(at) });
  };
  const forget = () => {
    for (const call of [
      phone.engine.play,
      phone.engine.load,
      phone.engine.seek,
    ])
      call.mockClear();
  };
  reach(time);
  player.pausePlayer();
  await h.sync();
  forget();
  return {
    ...h,
    reach,
    /** Presses Play and tells where the book goes on. */
    resume: async () => {
      forget();
      player.playPlayer();
      await vi.waitFor(() =>
        expect(
          phone.engine.play.mock.calls.length +
            phone.engine.load.mock.calls.length,
        ).toBe(1),
      );
      return player.getPlayerSession()?.time;
    },
  };
}

test("after a pause, Play goes back a little, more after a longer one", async () => {
  for (const [wait, at] of [
    [9 * second, 130_000],
    [minute, 125_000],
    [20 * minute, 115_000],
    [2 * day, 100_000],
  ] as const) {
    const h = await pausedAt(130_000);
    pass(wait);
    expect(await h.resume()).toBe(at);
    expect(phone.engine.seek.mock.calls).toEqual(
      at === 130_000 ? [] : [[at - 100_000]],
    );
    player.closePlayer();
  }
});

test("going back reaches into the track before, but not the chapter before", async () => {
  const h = await pausedAt(110_000);
  pass(20 * minute);
  expect(await h.resume()).toBe(95_000);
  expect(phone.engine.load).toHaveBeenCalledWith(copy(0), {
    offset: 95_000,
    play: true,
  });
  player.closePlayer();

  const late = await pausedAt(155_000);
  pass(2 * day);
  expect(await late.resume()).toBe(150_000);
});

test("a place chosen by hand plays from exactly there, also after a restart", async () => {
  const h = await pausedAt(130_000);
  player.seekTo(200_000.4);
  pass(day);
  expect(await h.resume()).toBe(200_000);

  player.pausePlayer();
  player.closePlayer();
  pass(day);
  await player.openPlayer({ ...h.file, autoplay: false });
  expect(await h.resume()).toBe(200_000);

  h.reach(210_000);
  player.pausePlayer();
  pass(day);
  expect(await h.resume()).toBe(180_000);
});

test.each([
  ["a skip", () => player.skipForward(), 160_000],
  ["a bookmark", () => player.jumpToMark(250_000), 240_000],
  ["the way back", () => backAgain(), 130_000],
])("Play does not go back after %s", async (_, move, at) => {
  const h = await pausedAt(130_000);
  move();
  pass(day);
  expect(await h.resume()).toBe(at);
});

function backAgain() {
  player.jumpToMark(250_000);
  player.seekTo(player.getPlayerSession()?.backTo ?? 0);
}

test("the pause counts from when the place was reached, also after a restart", async () => {
  const h = await pausedAt(130_000);
  player.closePlayer();
  pass(2 * day);
  await player.openPlayer({ ...h.file, autoplay: false });
  expect(player.getPlayerSession()).toMatchObject({ time: 130_000 });
  expect(await h.resume()).toBe(100_000);
});

test("a newer place from another device goes back by its own age", async () => {
  const h = await pausedAt(130_000);
  pass(2 * day);
  await h.listenElsewhere(200_000);
  pass(minute);
  expect(await h.resume()).toBe(195_000);
  expect(await h.placeOnServer()).toBe(200_000);
});

test("Play from outside goes back at once, and from the paused place", async () => {
  const h = await pausedAt(130_000);
  pass(20 * minute);
  phone.status({ playing: true, buffering: false, offset: 32_000 });
  expect(phone.engine.seek).toHaveBeenCalledExactlyOnceWith(15_000);
  // Reported before the seek was done.
  phone.status({ playing: true, buffering: false, offset: 32_500 });
  expect(player.getPlayerSession()).toMatchObject({
    time: 115_000,
    playing: true,
  });
  await h.sync();
  h.reach(118_000);
  expect(player.getPlayerSession()).toMatchObject({ time: 118_000 });
  expect(phone.engine.seek).toHaveBeenCalledOnce();
  expect(phone.engine.play).not.toHaveBeenCalled();
});

test("in the background of Android, Play goes back before the audio starts", async () => {
  vi.stubEnv("EXPO_OS", "android");
  const h = await pausedAt(130_000);
  phone.currentState = "background";
  pass(20 * minute);
  await h.listenElsewhere(200_000);
  pass(minute);

  player.playPlayer();
  expect(phone.engine.seek).toHaveBeenCalledExactlyOnceWith(15_000);
  expect(phone.engine.seek.mock.invocationCallOrder[0]).toBeLessThan(
    phone.engine.play.mock.invocationCallOrder[0] ?? 0,
  );
  await vi.waitFor(() =>
    expect(phone.engine.load).toHaveBeenCalledExactlyOnceWith(copy(1), {
      offset: 95_000,
      play: true,
    }),
  );
});

test("a Play that is paused before it is heard does not go back twice", async () => {
  const h = await pausedAt(130_000);
  pass(20 * minute);
  player.playPlayer();
  player.pausePlayer();
  expect(player.getPlayerSession()).toMatchObject({ time: 130_000 });
  expect(await h.resume()).toBe(115_000);

  player.pausePlayer();
  pass(20 * minute);
  expect(await h.resume()).toBe(115_000);
  expect(await h.placeOnServer()).toBe(130_000);
});

test("a status from before the pause, sent late, does not end it", async () => {
  const h = await pausedAt(130_000);
  pass(20 * minute);
  await h.resume();
  h.reach(120_000);
  player.pausePlayer();
  phone.status({ playing: true, buffering: false, offset: 20_100 });
  phone.status({ playing: false, buffering: false, offset: 20_100 });
  pass(20 * minute);
  expect(await h.resume()).toBe(105_100);
});

test("going back can be switched off", async () => {
  const h = await pausedAt(130_000);
  changePlayerSettings({ rewind: false });
  pass(day);
  expect(await h.resume()).toBe(130_000);
});

test("going back moves neither the saved place nor the progress backwards", async () => {
  const h = await pausedAt(130_000);
  const { bookId } = h.file;
  await ok(
    h.admin.api.reading.books[":bookId"].$put({
      param: { bookId },
      json: { status: "reading", date: toIsoDate(new Date()) },
    }),
  );
  await pullInto(h.db, h.admin.api);
  h.db.update(book).set({ duration: 300_000 }).run();
  const entries = () =>
    getMyReading(h.db, h.admin.id, bookId)?.current?.entries.map(
      ({ time }) => time,
    );
  await h.resume();
  h.reach(131_000);
  player.pausePlayer();
  expect(entries()).toEqual([131_000]);

  pass(2 * day);
  expect(await h.resume()).toBe(101_000);
  h.reach(105_000);
  pass(2 * minute);
  h.reach(110_000);
  player.pausePlayer();
  expect(entries()).toEqual([131_000]);
  expect(await h.placeOnServer()).toBe(131_000);

  await h.resume();
  h.reach(140_000);
  player.pausePlayer();
  expect(entries()).toEqual([140_000, 131_000]);
  expect(await h.placeOnServer()).toBe(140_000);
});

test("moving back by hand moves the saved place too", async () => {
  const h = await pausedAt(130_000);
  pass(20 * minute);
  await h.resume();
  h.reach(118_000);
  player.skipBack();
  expect(await h.placeOnServer()).toBe(103_000);
});

/** The book is being read, and was heard up to 130 seconds today. */
async function readingAt130() {
  const h = await pausedAt(129_000);
  const { bookId } = h.file;
  await ok(
    h.admin.api.reading.books[":bookId"].$put({
      param: { bookId },
      json: { status: "reading", date: toIsoDate(new Date()) },
    }),
  );
  await pullInto(h.db, h.admin.api);
  h.db.update(book).set({ duration: 300_000 }).run();
  await h.resume();
  h.reach(130_000);
  player.pausePlayer();
  const times = () =>
    getMyReading(h.db, h.admin.id, bookId)?.current?.entries.map(
      ({ time }) => time,
    );
  expect(times()).toEqual([130_000]);
  return { ...h, times };
}

test("moving back by hand takes the progress back too", async () => {
  const { times } = await readingAt130();
  player.skipBack();
  expect(times()).toEqual([115_000]);
  player.seekTo(20_000);
  expect(times()).toEqual([20_000]);
});

test("listening to an earlier passage again leaves the progress alone", async () => {
  const { times } = await readingAt130();
  player.jumpToMark(60_000);
  expect(times()).toEqual([130_000]);
  player.skipBack();
  expect(times()).toEqual([130_000]);
});

test("a place chosen outside of the player is where it goes on, open or not", async () => {
  const h = await readingAt130();
  player.moveAudiobook(h.file.bookId, 40_000);
  expect(player.getPlayerSession()).toMatchObject({ time: 40_000 });
  expect(await h.placeOnServer()).toBe(40_000);

  player.closePlayer();
  pass(minute);
  player.moveAudiobook(h.file.bookId, 20_000);
  expect(await h.placeOnServer()).toBe(20_000);
  await h.open();
  expect(player.getPlayerSession()).toMatchObject({ time: 20_000 });
});

test("the book played again from its end starts a new saved place", async () => {
  const h = await pausedAt(299_000);
  pass(20 * minute);
  expect(await h.resume()).toBe(284_000);
  phone.finish();
  expect(player.getPlayerSession()).toMatchObject({ atEnd: true });
  expect(await h.resume()).toBe(0);
  h.reach(20_000);
  player.pausePlayer();
  expect(await h.placeOnServer()).toBe(20_000);
});

test("the skips go as far as the person set them", async () => {
  await pausedAt(130_000);
  player.skipBack();
  expect(player.getPlayerSession()).toMatchObject({ time: 115_000 });
  changePlayerSettings({ skipBack: 45, skipForward: 60 });
  player.skipForward();
  expect(player.getPlayerSession()).toMatchObject({ time: 175_000 });
  player.skipBack();
  expect(player.getPlayerSession()).toMatchObject({ time: 130_000 });
});

const volume = () => phone.engine.setVolume.mock.lastCall?.[0];

test("only a move to another place counts as one", async () => {
  const h = await pausedAt(130_000);
  const moves = () => player.getPlayerSession()?.moves;
  const before = moves() ?? 0;
  pass(20 * minute);
  expect(await h.resume()).toBe(115_000);
  h.reach(118_000);
  player.pausePlayer();
  expect(moves()).toBe(before);

  player.seekTo(50_000);
  expect(moves()).toBe(before + 1);
  player.skipBack();
  expect(moves()).toBe(before + 2);
  player.jumpToMark(150_000);
  expect(moves()).toBe(before + 3);
});

/** Plays from `time` with a sleep timer. */
async function sleeping(time: number, choice: SleepChoice) {
  const h = await pausedAt(time);
  await h.resume();
  player.setSleep(choice);
  h.reach(time + second);
  expect(volume()).toBe(1);
  return {
    ...h,
    /** Lets the timer run down to its last `left` milliseconds, with the book at `at`. */
    runDown: (left: number, at: number) => {
      const { sleep } = player.getPlayerSession() ?? {};
      if (sleep?.kind === "time") {
        // `reach` lets 1.5 seconds pass itself.
        vi.useFakeTimers({
          toFake: ["Date"],
          now: sleep.until - left - 1500,
        });
      }
      h.reach(at);
    },
  };
}

test("the sound fades out over the sleep timer's last ten seconds and is back with the next Play", async () => {
  const h = await sleeping(10_000, 15);
  h.runDown(12_000, 20_000);
  expect(volume()).toBe(1);
  h.runDown(5000, 25_000);
  expect(volume()).toBeCloseTo(0.25);
  h.runDown(1000, 29_000);
  expect(volume()).toBeCloseTo(0.01);

  h.runDown(0, 30_000);
  expect(player.getPlayerSession()).toMatchObject({
    playing: false,
    sleep: null,
  });
  // Nothing sounds up before it is quiet.
  expect(volume()).toBeCloseTo(0.01);
  await h.resume();
  expect(volume()).toBe(1);
  h.reach(31_000);
  expect(volume()).toBe(1);
});

test("the end of a chapter fades out as it is heard, at any speed", async () => {
  const h = await sleeping(20_000, "chapter");
  h.reach(55_000);
  expect(volume()).toBeCloseTo(0.25);
  changePlayerSettings({ rate: 2 });
  h.reach(39_000);
  expect(volume()).toBe(1);
  h.reach(50_000);
  expect(volume()).toBeCloseTo(0.25);
  // A jump away from the end is heard at once.
  player.seekTo(30_000);
  expect(volume()).toBe(1);
});

test("a new timer, none, or a Play after a pause brings the sound back while it fades", async () => {
  const h = await sleeping(10_000, 15);
  h.runDown(5000, 25_000);
  player.setSleep(30);
  expect(volume()).toBe(1);
  h.runDown(5000, 26_000);
  player.setSleep("off");
  expect(volume()).toBe(1);

  player.setSleep(15);
  h.runDown(12_000, 26_500);
  h.runDown(8000, 27_000);
  expect(volume()).toBeCloseTo(0.64);
  player.pausePlayer();
  await h.resume();
  expect(volume()).toBe(1);
  // What is left of the timer fades from there.
  h.runDown(6000, 28_000);
  expect(volume()).toBe(1);
  h.runDown(3000, 31_000);
  expect(volume()).toBeCloseTo(0.25);
});

test("the sensor is used only while a timer of some minutes runs down with the book", async () => {
  const h = await sleeping(10_000, 15);
  expect(phone.shake).toBeNull();
  changePlayerSettings({ shake: true });
  expect(phone.shake).not.toBeNull();

  player.pausePlayer();
  expect(phone.shake).toBeNull();
  await h.resume();
  expect(phone.shake).not.toBeNull();
  player.setSleep("chapter");
  expect(phone.shake).toBeNull();
  player.setSleep(15);
  expect(phone.shake).not.toBeNull();
  changePlayerSettings({ shake: false });
  expect(phone.shake).toBeNull();
  changePlayerSettings({ shake: true });
  player.closePlayer();
  expect(phone.shake).toBeNull();
});

test("shaking starts the timer again with its length and brings the sound back", async () => {
  const h = await sleeping(10_000, 30);
  changePlayerSettings({ shake: true });
  h.runDown(5000, 25_000);
  phone.shake?.();
  expect(volume()).toBe(1);
  expect(player.getPlayerSession()).toMatchObject({
    playing: true,
    sleep: { kind: "time", until: Date.now() + 30 * minute },
  });
  expect(phone.vibrate).toHaveBeenCalledOnce();
});

test("shaking within two minutes after the timer stopped the book plays on and starts the timer again", async () => {
  const waits: { ms: number; end: () => void }[] = [];
  const h = await sleeping(20_000, 15);
  changePlayerSettings({ shake: true });
  phone.nativeWait = (ms) =>
    new Promise((end) => {
      waits.push({ ms, end });
    });
  h.runDown(0, 30_000);
  expect(player.getPlayerSession()).toMatchObject({ playing: false });
  expect(phone.stayAwake).toHaveBeenCalledExactlyOnceWith(2 * minute);

  phone.engine.play.mockClear();
  pass(minute);
  phone.shake?.();
  const until = Date.now() + 15 * minute;
  await vi.waitFor(() => expect(phone.engine.play).toHaveBeenCalledOnce());
  // Like any Play after a minute.
  expect(player.getPlayerSession()).toMatchObject({
    playing: true,
    time: 25_000,
    sleep: { kind: "time", until },
  });
  expect(volume()).toBe(1);

  h.runDown(0, 40_000);
  // The end of the first two minutes says nothing about these.
  const [first, second] = waits.filter(({ ms }) => ms === 2 * minute);
  first?.end();
  await Promise.resolve();
  expect(phone.shake).not.toBeNull();
  second?.end();
  await vi.waitFor(() => expect(phone.shake).toBeNull());
  expect(player.getPlayerSession()).toMatchObject({ playing: false });
});

test("shaking later than two minutes after the stop does nothing, also when the app was suspended", async () => {
  const h = await sleeping(20_000, 15);
  changePlayerSettings({ shake: true });
  phone.nativeWait = () => new Promise(() => {});
  h.runDown(0, 30_000);
  pass(2 * minute + 1);
  phone.shake?.();
  expect(player.getPlayerSession()).toMatchObject({
    playing: false,
    sleep: null,
  });
  expect(phone.vibrate).not.toHaveBeenCalled();
});

test("a book stopped by hand, or at the end of a chapter, does not start by shaking", async () => {
  const h = await sleeping(20_000, 15);
  changePlayerSettings({ shake: true });
  player.pausePlayer();
  expect(phone.shake).toBeNull();
  await h.resume();
  player.setSleep("chapter");
  h.reach(60_000);
  expect(player.getPlayerSession()).toMatchObject({ playing: false });
  expect(phone.shake).toBeNull();
});

test("five minutes are added to a sleep timer by the clock, which then fades at its new end", async () => {
  const h = await sleeping(10_000, 15);
  const { sleep } = player.getPlayerSession() ?? {};
  const until = sleep?.kind === "time" ? sleep.until : 0;
  player.addSleepMinutes(5);
  expect(player.getPlayerSession()).toMatchObject({
    sleep: { kind: "time", until: until + 5 * minute },
    sleepSpan: 20 * minute,
  });
  h.runDown(12_000, 20_000);
  expect(volume()).toBe(1);
  h.runDown(5000, 25_000);
  expect(volume()).toBeLessThan(1);
});

test("shaking after more minutes gives back the length that was chosen", async () => {
  await sleeping(10_000, 15);
  changePlayerSettings({ shake: true });
  player.addSleepMinutes(5);
  phone.shake?.();
  expect(player.getPlayerSession()).toMatchObject({
    sleep: { kind: "time", until: Date.now() + 15 * minute },
    sleepSpan: 15 * minute,
  });
});

test("no minutes are added to a sleep timer by the chapter", async () => {
  await sleeping(10_000, "chapter");
  const { sleep } = player.getPlayerSession() ?? {};
  player.addSleepMinutes(5);
  expect(player.getPlayerSession()?.sleep).toBe(sleep);
});

test("a speed that is still being chosen sounds at once and is not saved", async () => {
  await sleeping(10_000, "chapter");
  player.previewRate(1.5);
  expect(phone.engine.setRate).toHaveBeenLastCalledWith(1.5);
  expect(player.getPlayerSession()).toMatchObject({ rate: 1.5 });
  expect(playerSettings(phone.db).rate).toBe(1);
});
