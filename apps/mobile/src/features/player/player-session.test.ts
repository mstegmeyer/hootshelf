import { toIsoDate } from "@hootshelf/core";
import { createTestApp } from "@hootshelf/server/test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recordDownload } from "../../data/downloads.ts";
import { positionToOpen } from "../../data/positions.ts";
import { getMyReading } from "../../data/reading.ts";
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
  session: {
    server: "http://server.test",
    token: "" as string | null,
    user: { id: "" },
  },
  sessionChanged: undefined as unknown as () => void,
  downloadWhileListening: vi.fn(async (_: object, _again: boolean) => true),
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
vi.mock("../downloads/downloads.ts", () => ({
  downloadWhileListening: phone.downloadWhileListening,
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
  await h.listenElsewhere(1800);
  phone.engine.load.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });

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

test("ten minutes without a sound end the waiting, and Play goes on from there", async () => {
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

  h.net.fault = () => undefined;
  player.playPlayer();
  await h.loads(h.fromServer(0), 1200);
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
