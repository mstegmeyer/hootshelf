import type { ErrorCode } from "@hootshelf/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../lib/api";
import type { TranscriptState } from "./queries";
import {
  type Book,
  createTranscriber,
  type Ending,
  type TranscriberCalls,
} from "./transcriber";
import type { FromWorker, Piece } from "./worker-messages";

const hour = 3_600_000;
const model = "Small";
const book: Book = { fileId: "a", title: "A", language: "en", model };
const other: Book = { fileId: "b", title: "B", language: "de", model };

const stateOf = (
  until: number | null | undefined,
  createdAt = 1,
): TranscriptState => ({
  createdAt,
  tracks: [],
  transcript:
    until === undefined
      ? null
      : {
          createdAt: 2,
          lines: 1,
          hasCopies: false,
          until,
          inBrowser: true,
          model,
        },
});

const piece = (from: number, to: number): Piece => ({ from, to, lines: [] });

const refused = (status: number, code: ErrorCode) =>
  new ApiError(status, code, code);

function fakeWorker() {
  return {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null as Worker["onmessage"],
    onerror: null as Worker["onerror"],
  };
}

/** A server that keeps how far each transcript reaches, and a transcriber on it. */
function setup() {
  const until = new Map<string, number | null>();
  const sent: string[] = [];
  const store = (fileId: string, { to }: Piece) => {
    until.set(fileId, to === 6 * hour ? null : to);
    return stateOf(until.get(fileId));
  };
  const calls = {
    state: vi.fn(async (fileId: string) => stateOf(until.get(fileId))),
    tracks: vi.fn(async () => [
      { url: "/0", duration: 3 * hour },
      { url: "/1", duration: 3 * hour },
    ]),
    append: vi.fn<TranscriberCalls["append"]>(async (fileId, body) => {
      sent.push(`${fileId} ${body.from}-${body.to}`);
      return store(fileId, body);
    }),
  };
  const workers: ReturnType<typeof fakeWorker>[] = [];
  const onEnd = vi.fn<(book: Book, ending: Ending) => void>();
  const whenAwake = vi.fn(async () => {});
  const remember = vi.fn<(books: Book[]) => void>();
  const transcriber = createTranscriber({
    calls,
    startWorker: () => {
      const worker = fakeWorker();
      workers.push(worker);
      return worker;
    },
    whenAwake,
    now: () => Date.now(),
    remember,
    onEnd,
  });
  const say = async (message: FromWorker, index = workers.length - 1) => {
    const worker = workers[index] as ReturnType<typeof fakeWorker>;
    worker.onmessage?.call(
      worker as unknown as Worker,
      { data: message } as MessageEvent,
    );
    await settle();
  };
  const hear = (from: number, to: number) =>
    say({ type: "piece", piece: piece(from, to) });
  const start = async (started = book) => {
    transcriber.start(started);
    await settle();
  };
  return {
    until,
    sent,
    store,
    calls,
    workers,
    onEnd,
    whenAwake,
    remember,
    transcriber,
    say,
    hear,
    start,
  };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const wait = () => vi.advanceTimersByTimeAsync(30_000);
const broken: FromWorker = { type: "failed", reason: "broken", message: "no" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createTranscriber", () => {
  it("sends each piece and finishes after the last one is stored", async () => {
    const {
      transcriber,
      calls,
      workers,
      sent,
      onEnd,
      store,
      say,
      hear,
      start,
    } = setup();
    await start();
    expect(workers[0]?.postMessage).toHaveBeenCalledWith({
      model,
      language: "en",
      from: 0,
      tracks: [
        { url: "/0", duration: 3 * hour },
        { url: "/1", duration: 3 * hour },
      ],
    });
    await say({ type: "loading", loaded: 5, total: 10 });
    expect(transcriber.get().current).toMatchObject({
      phase: "model",
      loaded: 5,
      toLoad: 10,
      total: 6 * hour,
    });

    await hear(0, hour);
    let answer = () => {};
    calls.append.mockImplementationOnce(
      (fileId, body) =>
        new Promise((resolve) => {
          answer = () => resolve(store(fileId, body));
        }),
    );
    await hear(hour, 6 * hour);
    await say({ type: "finished" });
    expect(onEnd).not.toHaveBeenCalled();

    answer();
    await settle();
    expect(calls.append).toHaveBeenNthCalledWith(1, "a", {
      createdAt: 1,
      model,
      ...piece(0, hour),
    });
    expect(sent).toEqual([`a 0-${hour}`]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "finished");
    expect(transcriber.get()).toEqual({
      current: null,
      waiting: [],
      ended: { a: "finished" },
    });
    expect(workers[0]?.terminate).toHaveBeenCalled();
  });

  it("goes on where the transcript ends", async () => {
    const { until, workers, start } = setup();
    until.set("a", 4_000_000);
    await start();
    expect(workers[0]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ from: 4_000_000 }),
    );
  });

  it("does not hear a complete transcript again", async () => {
    const { until, workers, onEnd, start } = setup();
    until.set("a", null);
    await start();
    expect(workers).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledWith(book, "movedOn");
  });

  it("does not go on with what another model began", async () => {
    const { until, workers, onEnd, start } = setup();
    until.set("a", hour);
    const larger = { ...book, model: "Large" };
    await start(larger);
    expect(workers).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledWith(larger, "movedOn");
  });

  it.each([
    ["a complete", null],
    ["an unfinished", hour],
  ])("begins anew in place of %s transcript", async (_, old) => {
    const { until, calls, workers, hear, start } = setup();
    until.set("a", old);
    await start({ ...book, model: "Large", replaces: 2 });
    expect(workers[0]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ model: "Large", from: 0 }),
    );
    await hear(0, hour);
    expect(calls.append).toHaveBeenCalledWith("a", {
      createdAt: 1,
      model: "Large",
      replaces: 2,
      ...piece(0, hour),
    });
  });

  it("does not take the old transcript for a piece whose answer was lost", async () => {
    const { until, calls, onEnd, say, hear, start } = setup();
    until.set("a", null);
    const again = { ...book, replaces: 2 };
    await start(again);
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, 6 * hour);
    await say({ type: "finished" });
    await wait();
    expect(calls.append).toHaveBeenCalledTimes(2);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(again, "finished");
  });

  it("takes the next book in line, with its state of that moment", async () => {
    const { transcriber, calls, until, workers, hear, say, start } = setup();
    await start();
    await start(other);
    await start(other);
    await start(book);
    expect(transcriber.get().waiting).toEqual([other]);
    expect(calls.state).toHaveBeenCalledTimes(1);

    until.set("b", hour);
    await hear(0, 6 * hour);
    await say({ type: "finished" });
    expect(transcriber.get().current?.fileId).toBe("b");
    expect(workers[1]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ language: "de", from: hour }),
    );
  });

  it("takes a book out of the line", async () => {
    const { transcriber, onEnd, start } = setup();
    await start();
    await start(other);
    transcriber.stop("b");
    expect(transcriber.get()).toMatchObject({ waiting: [], ended: {} });
    expect(transcriber.get().current?.fileId).toBe("a");
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("forgets how a book ended when it is started again", async () => {
    const { transcriber, start } = setup();
    await start();
    transcriber.stop("a");
    expect(transcriber.get().ended).toEqual({ a: "stopped" });
    await start();
    expect(transcriber.get().ended).toEqual({});
  });

  it("keeps pieces while the server is away and sends them in order", async () => {
    const { transcriber, calls, sent, workers, hear, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    await hear(hour, 2 * hour);
    expect(transcriber.get().current?.offline).toBe(true);
    expect(calls.append).toHaveBeenCalledTimes(1);
    expect(workers[0]?.terminate).not.toHaveBeenCalled();

    transcriber.sendNow();
    await settle();
    expect(sent).toEqual([`a 0-${hour}`, `a ${hour}-${2 * hour}`]);
    expect(transcriber.get().current?.offline).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  // Traefik answers 404 while a container restarts, Cloudflare 521 or 530.
  it.each([404, 502, 503, 504, 521, 530])(
    "tries again after a proxy's %i",
    async (status) => {
      const { calls, sent, hear, start } = setup();
      await start();
      calls.append.mockRejectedValueOnce(refused(status, "internal"));
      await hear(0, hour);
      calls.state.mockRejectedValueOnce(refused(status, "internal"));
      await wait();
      expect(sent).toEqual([]);
      await wait();
      expect(sent).toEqual([`a 0-${hour}`]);
    },
  );

  it.each([
    ["a piece", hour],
    ["the last piece", 6 * hour],
  ])("does not send %s twice when it was stored", async (_, to) => {
    const { transcriber, calls, store, onEnd, hear, say, start } = setup();
    await start();
    calls.append.mockImplementationOnce(async (fileId, body) => {
      store(fileId, body);
      throw new TypeError("Failed to fetch");
    });
    await hear(0, to);
    await say({ type: "finished" });
    expect(onEnd).not.toHaveBeenCalled();
    await wait();
    expect(calls.append).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(book, "finished");
    expect(transcriber.get().current).toBeNull();
  });

  it("takes a piece as stored that a slow first try has stored by now", async () => {
    const { calls, store, sent, onEnd, hear, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(refused(504, "internal"));
    await hear(0, hour);
    calls.append.mockImplementationOnce(async (fileId, body) => {
      store(fileId, body);
      throw refused(409, "transcript_moved_on");
    });
    await wait();
    expect(onEnd).not.toHaveBeenCalled();
    await hear(hour, 2 * hour);
    expect(sent).toEqual([`a ${hour}-${2 * hour}`]);
  });

  it("says that the server is away while the worker cannot read", async () => {
    const { transcriber, say, start } = setup();
    await start();
    await say({ type: "away" });
    expect(transcriber.get().current?.offline).toBe(true);
    await say({ type: "progress", position: 35_000 });
    expect(transcriber.get().current?.offline).toBe(false);
  });

  it("stays offline while a piece waits, though the worker goes on", async () => {
    const { transcriber, calls, hear, say, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    await say({ type: "progress", position: hour + 35_000 });
    expect(transcriber.get().current?.offline).toBe(true);
  });

  it("reads the state of a book again while the server is away", async () => {
    const { transcriber, calls, workers, start } = setup();
    calls.state.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await start();
    expect(transcriber.get().current?.offline).toBe(true);
    calls.tracks.mockRejectedValueOnce(refused(503, "internal"));
    await wait();
    expect(workers).toHaveLength(0);
    await wait();
    expect(workers).toHaveLength(1);
    expect(transcriber.get().current?.offline).toBe(false);
  });

  it.each([
    [refused(409, "transcript_moved_on"), "movedOn"],
    [refused(409, "audiobook_replaced"), "replaced"],
    [refused(507, "demo_full"), "demoFull"],
    [refused(400, "invalid_transcript"), "broken"],
  ])("ends with the reason of a refusal: %s", async (error, ending) => {
    const { calls, workers, onEnd, hear, say, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(error);
    await hear(0, hour);
    await hear(hour, 2 * hour);
    await say({ type: "finished" });
    await wait();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, ending);
    expect(workers[0]?.terminate).toHaveBeenCalled();
    expect(calls.append).toHaveBeenCalledTimes(1);
  });

  it.each(["noModel", "unreadable"] as const)(
    "stores what was heard and ends with the worker's reason: %s",
    async (reason) => {
      const { calls, sent, workers, onEnd, hear, say, start } = setup();
      await start();
      calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await hear(0, hour);
      await say({ type: "failed", reason, message: "no" });
      expect(workers[0]?.terminate).toHaveBeenCalled();
      expect(onEnd).not.toHaveBeenCalled();
      await hear(hour, 2 * hour);
      await wait();
      expect(sent).toEqual([`a 0-${hour}`]);
      expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, reason);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("ends at once when the worker fails with nothing kept", async () => {
    const { onEnd, say, start } = setup();
    await start();
    await say({ type: "failed", reason: "noModel", message: "no" });
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "noModel");
  });

  it.each([
    [
      "says so",
      (worker: ReturnType<typeof fakeWorker>) =>
        worker.onmessage?.call({} as Worker, { data: broken } as MessageEvent),
    ],
    [
      "fails itself",
      (worker: ReturnType<typeof fakeWorker>) =>
        worker.onerror?.call({} as AbstractWorker, {} as ErrorEvent),
    ],
  ])("goes on after the last piece when the worker %s", async (_, fail) => {
    const { transcriber, workers, onEnd, hear, say, start } = setup();
    await start();
    await hear(0, hour);
    await say({ type: "progress", position: hour + 35_000 });
    fail(workers[0] as ReturnType<typeof fakeWorker>);
    await settle();
    expect(workers[0]?.terminate).toHaveBeenCalled();
    expect(workers).toHaveLength(1);
    expect(transcriber.get().current).toMatchObject({
      phase: "model",
      closing: false,
    });
    await wait();
    expect(workers).toHaveLength(2);
    expect(workers[1]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ from: hour }),
    );
    expect(transcriber.get().current?.position).toBe(hour);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("goes on only once the browser lets it", async () => {
    const { workers, whenAwake, say, start } = setup();
    let wake = () => {};
    whenAwake.mockReturnValueOnce(
      new Promise((resolve) => {
        wake = resolve;
      }),
    );
    await start();
    await say(broken);
    await wait();
    expect(workers).toHaveLength(1);
    wake();
    await settle();
    expect(workers).toHaveLength(2);
  });

  it("stores what was heard before it goes on", async () => {
    const { calls, sent, workers, hear, say, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    await say(broken);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(workers).toHaveLength(1);
    await wait();
    expect(sent).toEqual([`a 0-${hour}`]);
    expect(workers[1]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ from: hour }),
    );
  });

  it("gives up after three more tries without a new piece", async () => {
    const { workers, onEnd, hear, say, start } = setup();
    await start();
    for (let i = 0; i < 2; i++) {
      await say(broken);
      await vi.advanceTimersByTimeAsync(150_000);
    }
    await hear(0, hour);
    for (let i = 0; i < 3; i++) {
      await say(broken);
      await vi.advanceTimersByTimeAsync(150_000);
    }
    expect(workers).toHaveLength(6);
    expect(onEnd).not.toHaveBeenCalled();
    await say(broken);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "broken");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not go on after Stop", async () => {
    const { transcriber, calls, sent, workers, onEnd, hear, say, start } =
      setup();
    await start();
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    await say(broken);
    await vi.advanceTimersByTimeAsync(20_000);
    transcriber.stop("a");
    await wait();
    expect(sent).toEqual([`a 0-${hour}`]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "stopped");
    expect(workers).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still sends what is finished after Stop", async () => {
    const { transcriber, sent, calls, workers, onEnd, hear, start } = setup();
    await start();
    await start(other);
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    await hear(hour, 2 * hour);
    expect(transcriber.get().current?.closing).toBe(false);
    transcriber.stop("a");
    expect(transcriber.get().current?.closing).toBe(true);
    expect(workers[0]?.terminate).toHaveBeenCalled();
    await hear(2 * hour, 3 * hour);
    expect(onEnd).not.toHaveBeenCalled();
    await wait();
    expect(sent).toEqual([`a 0-${hour}`, `a ${hour}-${2 * hour}`]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "stopped");
    expect(transcriber.get().current?.fileId).toBe("b");
  });

  it("starts no worker for a book stopped while its state is read", async () => {
    const { transcriber, calls, workers, onEnd } = setup();
    transcriber.start(book);
    transcriber.stop("a");
    await settle();
    expect(workers).toHaveLength(0);
    expect(calls.tracks).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(book, "stopped");
  });

  it("remembers its books in order for a page that is loaded again", async () => {
    const { transcriber, remember, say, start } = setup();
    await start();
    await start(other);
    expect(remember).toHaveBeenLastCalledWith([book, other]);
    await say({ type: "finished" });
    expect(remember).toHaveBeenLastCalledWith([other]);
    transcriber.stop("b");
    expect(remember).toHaveBeenLastCalledWith([]);
  });

  it("remembers a heard book until its last piece is stored", async () => {
    const { calls, remember, say, hear, start } = setup();
    await start();
    calls.append.mockRejectedValueOnce(new TypeError("away"));
    await hear(0, 6 * hour);
    await say({ type: "finished" });
    expect(remember).toHaveBeenLastCalledWith([book]);
    await wait();
    expect(remember).toHaveBeenLastCalledWith([]);
  });

  it("does not remember a stopped book whose last piece still waits", async () => {
    const { transcriber, calls, remember, hear, start } = setup();
    await start();
    await start(other);
    calls.append.mockRejectedValueOnce(new TypeError("away"));
    await hear(0, hour);
    transcriber.stop("a");
    expect(transcriber.get().current).toMatchObject({ closing: true });
    expect(remember).toHaveBeenLastCalledWith([other]);
  });

  it("goes on with the remembered books after the last stored piece", async () => {
    const { transcriber, until, workers } = setup();
    until.set("a", hour);
    transcriber.resume([book, other]);
    await settle();
    expect(workers).toHaveLength(1);
    expect(workers[0]?.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ language: "en", from: hour }),
    );
    expect(transcriber.get().waiting).toEqual([other]);
  });

  it("remembers resumed books only once a new piece is stored", async () => {
    const { transcriber, remember, say, hear } = setup();
    transcriber.resume([book, other]);
    await settle();
    await say({ type: "progress", position: 1000 });
    expect(remember).toHaveBeenLastCalledWith([]);
    await hear(0, hour);
    expect(remember).toHaveBeenLastCalledWith([book, other]);
  });

  it("remembers resumed books at once when another is started", async () => {
    const { transcriber, remember, start } = setup();
    transcriber.resume([book]);
    await start(other);
    expect(remember).toHaveBeenLastCalledWith([book, other]);
  });

  it("leaves nothing behind when it is disposed", async () => {
    const { transcriber, calls, workers, onEnd, hear, start } = setup();
    await start();
    await start(other);
    calls.append.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await hear(0, hour);
    transcriber.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(workers[0]?.terminate).toHaveBeenCalled();
    expect(transcriber.get()).toMatchObject({ current: null, waiting: [] });
    await hear(hour, 2 * hour);
    expect(calls.append).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("says how long it will take", async () => {
    const { transcriber, say, start } = setup();
    await start();
    await say({ type: "progress", position: 0 });
    await vi.advanceTimersByTimeAsync(19_000);
    await say({ type: "progress", position: 912_000 });
    expect(transcriber.get().current).toMatchObject({
      phase: "hearing",
      secondsLeft: null,
    });
    await vi.advanceTimersByTimeAsync(11_000);
    await say({ type: "progress", position: 1_440_000 });
    expect(transcriber.get().current).toMatchObject({
      position: 1_440_000,
      secondsLeft: 420,
    });
  });

  it("does not count the computer's sleep as work", async () => {
    const { transcriber, say, start } = setup();
    await start();
    await say({ type: "progress", position: 0 });
    await vi.advanceTimersByTimeAsync(8 * hour);
    await say({ type: "progress", position: 35_000 });
    expect(transcriber.get().current?.secondsLeft).toBeNull();
    await vi.advanceTimersByTimeAsync(20_000);
    await say({ type: "progress", position: 1_235_000 });
    expect(transcriber.get().current?.secondsLeft).toBe(339);
  });

  it("tells its listeners", async () => {
    const { transcriber, start } = setup();
    const listener = vi.fn();
    const unsubscribe = transcriber.subscribe(listener);
    await start();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    transcriber.stop("a");
    expect(listener).not.toHaveBeenCalled();
  });
});
