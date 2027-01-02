import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHeldStore } from "./held.ts";
import { fakeClock } from "./test/fake-clock.ts";

let clock: ReturnType<typeof fakeClock>;
let store: ReturnType<typeof createHeldStore>;
const send = vi.fn(async () => {});
const failed = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  clock = fakeClock();
  store = createHeldStore(clock);
});

describe("holding", () => {
  it("sends after ten seconds and hides the thing until it is gone", async () => {
    const sent = Promise.withResolvers<void>();
    const send = vi.fn(() => sent.promise);
    store.hold({ keys: ["loan:1"], send, failed });
    await clock.advance(9_999);
    expect(send).not.toHaveBeenCalled();
    await clock.advance(1);
    expect(send).toHaveBeenCalledExactlyOnceWith({ leaving: false });
    expect(store.keys().has("loan:1")).toBe(true);
    expect(store.undo("loan:1")).toBe(false);
    sent.resolve();
    await clock.advance(0);
    expect(store.keys().size).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  });

  it("gives each thing its own ten seconds", async () => {
    const sendLater = vi.fn(async () => {});
    store.hold({ keys: ["loan:1"], send, failed });
    await clock.advance(4_000);
    store.hold({ keys: ["loan:2"], send: sendLater, failed });
    await clock.advance(6_000);
    expect(send).toHaveBeenCalledOnce();
    expect(sendLater).not.toHaveBeenCalled();
    expect([...store.keys()]).toEqual(["loan:2"]);
    await clock.advance(4_000);
    expect(sendLater).toHaveBeenCalledOnce();
  });

  it("sends later what is to wait longer", async () => {
    store.hold({ keys: ["loan:1"], waitMs: 30_000, send, failed });
    await clock.advance(29_999);
    expect(send).not.toHaveBeenCalled();
    await clock.advance(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it("sends once when the same things are held twice", async () => {
    const second = vi.fn(async () => {});
    store.hold({ keys: ["book:1", "book:2"], send, failed });
    const held = store.keys();
    store.hold({ keys: ["book:2", "book:1"], send: second, failed });
    expect(store.keys()).toBe(held);
    await clock.advance(20_000);
    expect(send).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("holds no part of what is held already", async () => {
    const part = vi.fn(async () => {});
    store.hold({ keys: ["book:1"], send, failed });
    const copy = { keys: ["copy:1"], within: "book:1", send: part, failed };
    expect(store.hold(copy)).toBe(false);
    expect([...store.keys()]).toEqual(["book:1"]);
    store.undo("book:1");
    await clock.advance(20_000);
    expect(part).not.toHaveBeenCalled();
    expect(store.hold(copy)).toBe(true);
  });

  it("takes the parts back with the whole, unless they are being sent", async () => {
    const sent = Promise.withResolvers<void>();
    const part = (id: string, send: () => Promise<void>) =>
      store.hold({ keys: [id], within: "book:1", send, failed });
    part("copy:1", () => sent.promise);
    await clock.advance(4_000);
    part("copy:2", send);
    store.hold({ keys: ["copy:3"], within: "book:2", send, failed });
    await clock.advance(6_000);
    store.undo("book:1");
    expect([...store.keys()]).toEqual(["copy:1", "copy:3"]);
  });

  it("does not hold a thing again while it is being sent", async () => {
    const sent = Promise.withResolvers<void>();
    store.hold({ keys: ["book:1"], send: () => sent.promise, failed });
    await clock.advance(10_000);
    store.hold({ keys: ["book:1"], send, failed });
    sent.resolve();
    await clock.advance(20_000);
    expect(send).not.toHaveBeenCalled();
    expect(store.keys().size).toBe(0);
  });

  it("tells what is being sent, which no undo brings back", async () => {
    const sent = Promise.withResolvers<void>();
    store.hold({ keys: ["loan:1"], send: () => sent.promise, failed });
    store.hold({ keys: ["loan:2"], send, failed });
    store.undo("loan:2");
    await clock.advance(9_999);
    const listener = vi.fn();
    store.subscribe(listener);
    const held = store.keys();
    const none = store.sending();
    expect(none.size).toBe(0);
    await clock.advance(1);
    expect([...store.sending()]).toEqual(["loan:1"]);
    expect(store.keys()).toBe(held);
    expect(store.sending()).not.toBe(none);
    expect(listener).toHaveBeenCalledOnce();
    sent.resolve();
    await clock.advance(0);
    expect(store.sending().size).toBe(0);
  });

  it("says whether it holds something new", () => {
    expect(store.hold({ keys: ["loan:1"], send, failed })).toBe(true);
    expect(store.hold({ keys: ["loan:1"], send, failed })).toBe(false);
  });

  it("holds things that are only partly held already", async () => {
    store.hold({ keys: ["book:1"], send, failed });
    store.hold({ keys: ["book:1", "book:2"], send, failed });
    expect([...store.keys()]).toEqual(["book:1", "book:2"]);
    await clock.advance(10_000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["undo", () => store.undo("loan:1")],
    ["flush", () => store.flush()],
  ])("sends once when %s is called while it is being sent", async (_, act) => {
    const returned: unknown[] = [];
    const send = vi.fn(async () => {
      if (returned.length === 0) returned.push("called", act());
    });
    store.hold({ keys: ["loan:1"], send, failed });
    await clock.advance(20_000);
    expect(send).toHaveBeenCalledOnce();
    expect(returned[1]).not.toBe(true);
    expect(store.keys().size).toBe(0);
  });

  it("brings the thing back when it is refused", async () => {
    store.hold({
      keys: ["copy:1"],
      send: () => Promise.reject(new Error("lent")),
      failed,
    });
    await clock.advance(10_000);
    expect(failed).toHaveBeenCalledExactlyOnceWith(new Error("lent"));
    expect(store.keys().size).toBe(0);
  });

  it("brings the thing back when sending throws before it has a promise", async () => {
    store.hold({
      keys: ["copy:1"],
      send: () => {
        throw new Error("no address");
      },
      failed,
    });
    await clock.advance(10_000);
    expect(failed).toHaveBeenCalledExactlyOnceWith(new Error("no address"));
    expect(store.keys().size).toBe(0);
  });

  it("can hold a refused thing again as soon as it is told", async () => {
    const refuse = () => Promise.reject(new Error("offline"));
    const holdAgain = () => store.hold({ keys: ["copy:1"], send, failed });
    store.hold({ keys: ["copy:1"], send: refuse, failed: holdAgain });
    await clock.advance(10_000);
    expect(store.keys().has("copy:1")).toBe(true);
    await clock.advance(10_000);
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("undo", () => {
  it("sends nothing after an undo, for all things held together", async () => {
    store.hold({ keys: ["book:1", "book:2"], send, failed });
    expect(store.undo("book:2")).toBe(true);
    await clock.advance(10_000);
    expect(send).not.toHaveBeenCalled();
    expect(store.keys().size).toBe(0);
  });

  it("takes back every deletion the thing is in, so that all of it is back", async () => {
    store.hold({ keys: ["book:1", "book:2"], send, failed });
    store.hold({ keys: ["book:2", "book:3"], send, failed });
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.undo("book:2")).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
    expect(store.keys().size).toBe(0);
    await clock.advance(10_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("does not call a thing back that another deletion still takes away", async () => {
    const sent = Promise.withResolvers<void>();
    store.hold({ keys: ["book:1"], send: () => sent.promise, failed });
    await clock.advance(5_000);
    store.hold({ keys: ["book:1", "book:2"], send, failed });
    await clock.advance(5_000);
    expect(store.undo("book:1")).toBe(false);
    expect([...store.keys()]).toEqual(["book:1"]);
    sent.resolve();
    await clock.advance(10_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("leaves other things held", async () => {
    store.hold({ keys: ["book:1"], send, failed });
    store.hold({ keys: ["book:2"], send, failed });
    store.undo("book:1");
    expect([...store.keys()]).toEqual(["book:2"]);
    await clock.advance(10_000);
    expect(send).toHaveBeenCalledOnce();
  });

  it("knows nothing of a thing that is not held", () => {
    expect(store.undo("book:1")).toBe(false);
  });
});

describe("flush", () => {
  it("sends everything at once when the page is left, and nothing twice", async () => {
    store.hold({ keys: ["loan:1"], send, failed });
    store.hold({ keys: ["loan:2"], send, failed });
    await store.flush({ leaving: true });
    await clock.advance(10_000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith({ leaving: true });
  });

  it("sends only the deletions that a thing is in", async () => {
    store.hold({ keys: ["entry:1", "entry:book"], send, failed });
    store.hold({ keys: ["entry:2", "entry:book"], send, failed });
    store.hold({ keys: ["loan:1"], send, failed });
    await store.send("entry:book");
    expect(send).toHaveBeenCalledTimes(2);
    expect([...store.keys()]).toEqual(["loan:1"]);
    await store.send("entry:book");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("sends before it returns, because a page that is left does not wait", () => {
    store.hold({ keys: ["loan:1"], send, failed });
    store.hold({ keys: ["loan:2"], send, failed });
    store.flush({ leaving: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("brings back what is refused while the page is left, and sends the rest", async () => {
    const refuse = () => Promise.reject(new Error("lent"));
    store.hold({ keys: ["copy:1"], send: refuse, failed });
    store.hold({ keys: ["loan:1"], send, failed });
    await store.flush({ leaving: true });
    expect(failed).toHaveBeenCalledExactlyOnceWith(new Error("lent"));
    expect(send).toHaveBeenCalledOnce();
    expect(store.keys().size).toBe(0);
  });

  it("waits for the other things when a callback throws", async () => {
    const sent = Promise.withResolvers<void>();
    const flushed = vi.fn();
    store.hold({
      keys: ["copy:1"],
      send: () => Promise.reject(new Error("lent")),
      failed: () => {
        throw new Error("no toast");
      },
    });
    store.hold({ keys: ["loan:1"], send: () => sent.promise, failed });
    store.flush().then(flushed, flushed);
    await clock.advance(0);
    expect(flushed).not.toHaveBeenCalled();
    expect([...store.keys()]).toEqual(["loan:1"]);
    sent.resolve();
    await clock.advance(0);
    expect(flushed).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(store.keys().size).toBe(0);
  });

  it("waits for what is already being sent", async () => {
    const sent = Promise.withResolvers<void>();
    const send = vi.fn(() => sent.promise);
    const flushed = vi.fn();
    store.hold({ keys: ["loan:1"], send, failed });
    await clock.advance(10_000);
    store.flush().then(flushed);
    await clock.advance(0);
    expect(flushed).not.toHaveBeenCalled();
    sent.resolve();
    await clock.advance(0);
    expect(flushed).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledExactlyOnceWith({ leaving: false });
  });
});

it("tells its listeners when the held things change and keeps the set in between", async () => {
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);
  const none = store.keys();
  expect(store.keys()).toBe(none);
  store.hold({ keys: ["loan:1"], send, failed });
  const held = store.keys();
  expect(held).not.toBe(none);
  expect(listener).toHaveBeenCalledOnce();
  await clock.advance(9_999);
  store.undo("loan:2");
  expect(store.keys()).toBe(held);
  expect(listener).toHaveBeenCalledOnce();
  await clock.advance(1);
  expect(store.keys()).not.toBe(held);
  // Once when it is sent, once when it is answered.
  expect(listener).toHaveBeenCalledTimes(3);
  unsubscribe();
  store.hold({ keys: ["loan:3"], send, failed });
  expect(listener).toHaveBeenCalledTimes(3);
});
