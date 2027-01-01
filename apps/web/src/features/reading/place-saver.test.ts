import { actionTimes } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastOptions } from "../../components/ui/toast";
import { createPlaceSaver, type Entry, PlaceNotSaved } from "./place-saver";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const today = "2026-12-31";
const at = (id: string, page: number): Entry => ({
  ...{ id, date: today, page },
  readingId: "reading",
});

/** A book of 300 pages with an entry from an earlier day. */
const setup = () => {
  const pages = new Map([["old", 60]]);
  const sent: string[] = [];
  const toasts: ToastOptions[] = [];
  const server = {
    async add(entry: Entry) {
      const page = "page" in entry ? entry.page : 0;
      sent.push(`add ${entry.id}`);
      if (!pages.has(entry.id)) pages.set(entry.id, page);
      return page === 300 ? { status: "read" } : null;
    },
    async remove(id: string) {
      sent.push(`remove ${id}`);
      pages.delete(id);
    },
  };
  const add = vi.fn(server.add);
  const remove = vi.fn(server.remove);
  const saved = vi.fn();
  const finished = vi.fn();
  const outranked = vi.fn();
  const refresh = vi.fn(async () => {});
  const isOutranked = vi.fn(async () => false);
  const saver = createPlaceSaver({
    add,
    remove,
    refresh,
    saved,
    finished,
    outranked,
    toast: (options) => {
      toasts.push(options);
      return () => void toasts.splice(toasts.indexOf(options), 1);
    },
    errorMessage: (error) => `Refused: ${error.message}`,
    isFinal: (error) => error.message === "refused",
    retryLabel: "Try again",
  });
  const move = (id: string, page: number, gone = "") =>
    saver.save(at(id, page), { gone, isOutranked });
  const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const untilUndo = () => pass(1500);
  return {
    ...{ saver, add, remove, server, pages, sent, toasts, saved, finished },
    ...{ move, isOutranked, outranked, refresh, pass, untilUndo },
  };
};

const offline = () => Promise.reject(new Error("offline"));

describe("one move", () => {
  it("is saved and taken back by deleting its entry", async () => {
    const { saver, move, pages, saved, pass, untilUndo } = setup();
    move("a", 90, "Page 90");
    expect(saver.view()).toMatchObject({ phase: "pressed", to: 90 });
    await pass();
    expect(saver.view()).toMatchObject({ phase: "done", to: null });
    expect(saved.mock.calls).toEqual([[90]]);

    await untilUndo();
    expect(saver.view().phase).toBe("undo");
    saver.press();
    expect(saver.view()).toMatchObject({ phase: "pressed", isUndoing: true });
    await pass();
    expect(saver.view().phase).toBe("undone");
    expect([...pages]).toEqual([["old", 60]]);
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it("stays where it was moved to until the data has it", async () => {
    const { saver, move, pass } = setup();
    const refreshed = Promise.withResolvers<void>();
    saver.update({ refresh: () => refreshed.promise });
    move("a", 90);
    await pass();
    expect(saver.view()).toMatchObject({ phase: "done", to: 90 });
    refreshed.resolve();
    await pass();
    expect(saver.view().to).toBeNull();
  });

  it("stays there when it fails, and is tried again under its id", async () => {
    const { saver, move, add, sent, pass } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    await pass();
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });
    saver.press();
    expect(saver.view()).toMatchObject({ isUndoing: false, isPressed: true });
    await pass();
    expect(saver.view().phase).toBe("done");
    expect(sent).toEqual(["add a"]);
  });

  it("shows that it is working while it is still being checked", async () => {
    const { saver, move, isOutranked, sent, pass } = setup();
    const checked = Promise.withResolvers<boolean>();
    isOutranked.mockReturnValueOnce(checked.promise);
    move("a", 90);
    await pass(300);
    expect(saver.view()).toMatchObject({ phase: "working", to: 90 });
    expect(sent).toEqual([]);
    checked.resolve(false);
    await pass();
    expect(sent).toEqual(["add a"]);
  });

  it("goes back when a failed one is given up", async () => {
    const { saver, move, add, toasts, pass } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    await pass();
    saver.forget();
    expect(saver.view()).toMatchObject({ phase: "idle", to: null });
    expect(toasts).toEqual([]);
  });
});

describe("a move shortly after another", () => {
  it("replaces its entry, and Undo goes back to its place", async () => {
    const { saver, move, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    move("b", 75);
    await pass();
    expect([...pages]).toEqual([
      ["old", 60],
      ["b", 75],
    ]);

    await untilUndo();
    saver.press();
    await pass();
    expect([...pages]).toEqual([
      ["old", 60],
      ["a", 90],
    ]);
  });

  it("is added before the one it replaces goes, so that no place is lost", async () => {
    const { saver, move, sent, pass, untilUndo } = setup();
    move("a", 90);
    await pass();
    move("b", 120);
    await untilUndo();
    saver.press();
    await pass();
    expect(sent).toEqual(["add a", "add b", "remove a", "add a", "remove b"]);
  });

  it("waits for the first one, which says nothing more", async () => {
    const { saver, move, server, add, sent, toasts, pass } = setup();
    const answer = Promise.withResolvers<void>();
    add.mockImplementationOnce(async (entry) => {
      await answer.promise;
      return server.add(entry);
    });
    move("a", 90, "Page 90");
    await pass();
    move("b", 120, "Page 120");
    await pass(300);
    expect(sent).toEqual([]);
    expect(saver.view()).toMatchObject({ phase: "working", to: 120 });

    answer.resolve();
    await pass();
    expect(sent).toEqual(["add a", "add b", "remove a"]);
    expect(saver.view().phase).toBe("done");
    expect(toasts).toEqual([]);
  });

  it("takes the place of one that failed, and goes back behind it", async () => {
    const { saver, move, add, pages, toasts, pass, untilUndo } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    await pass();
    move("b", 120);
    await untilUndo();
    saver.press();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
    expect(toasts).toEqual([]);
  });

  it("removes what the one before could not", async () => {
    const { saver, move, remove, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    remove.mockImplementationOnce(offline);
    move("b", 75);
    await pass();
    expect(saver.view().phase).toBe("failed");
    move("c", 70);
    await pass();
    expect([...pages.keys()]).toEqual(["old", "c"]);
  });

  it("removes what an undo that failed has brought back", async () => {
    const { saver, move, remove, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    move("b", 75);
    await untilUndo();
    remove.mockImplementationOnce(offline);
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old", "b", "a"]);
    move("c", 70);
    await pass();
    expect([...pages.keys()]).toEqual(["old", "c"]);
  });

  it("leaves the entry alone once its undo is over", async () => {
    const { saver, move, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    await pass(6000);
    expect(saver.view().phase).toBe("idle");
    move("b", 120);
    await pass();
    expect([...pages.keys()]).toEqual(["old", "a", "b"]);
  });

  it("does not bring back what is being taken back", async () => {
    const { saver, move, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    saver.press();
    move("b", 70);
    await untilUndo();
    expect([...pages.keys()]).toEqual(["old", "b"]);
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old"]);
  });
});

describe("giving up a move that failed", () => {
  it("removes its entry, which may have arrived", async () => {
    const { saver, move, server, add, pages, refresh, pass } = setup();
    add.mockImplementationOnce(async (entry) => {
      await server.add(entry);
      return offline();
    });
    move("a", 90);
    await pass();
    expect(saver.view().phase).toBe("failed");
    // What the screen shows may differ from the server since then.
    expect(refresh).toHaveBeenCalledTimes(1);
    saver.forget();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("goes back to the move before, which it could not replace", async () => {
    const { saver, move, remove, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    remove.mockImplementationOnce(offline);
    move("b", 120);
    await pass();
    saver.forget();
    await pass();
    expect([...pages]).toEqual([
      ["old", 60],
      ["a", 90],
    ]);
  });

  it("keeps the move when only its undo failed", async () => {
    const { saver, move, remove, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    move("b", 75);
    await untilUndo();
    remove.mockImplementationOnce(offline);
    saver.press();
    await pass();
    expect(saver.view()).toMatchObject({ phase: "failed", isUndoing: false });
    saver.forget();
    await pass();
    expect([...pages]).toEqual([
      ["old", 60],
      ["b", 75],
    ]);
  });
});

describe("a move that is kept", () => {
  it("is not offered to be undone any more", async () => {
    const { saver, move, pages, toasts, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    saver.keep();
    expect(saver.view().phase).toBe("idle");
    saver.press();
    saver.leave();
    await pass();
    expect([...pages.keys()]).toEqual(["old", "a"]);
    expect(toasts).toEqual([]);
  });

  it("is saved first when it is still on its way", async () => {
    const { saver, move, pages, toasts, pass } = setup();
    move("a", 90);
    saver.keep();
    saver.leave();
    await saver.answered();
    expect([...pages.keys()]).toEqual(["old", "a"]);
    await pass(10_000);
    expect(saver.view().phase).toBe("idle");
    expect(toasts).toEqual([]);
  });

  it("says that it failed, and can be undone once it is tried again", async () => {
    const { saver, move, add, pages, toasts, pass, untilUndo } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    saver.keep();
    await pass();
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });
    saver.keep();
    expect(saver.view().phase).toBe("failed");

    saver.press();
    await untilUndo();
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old"]);
    expect(toasts).toEqual([]);
  });

  it("takes its undo out of the message it was offered in", async () => {
    const { saver, move, toasts, pass } = setup();
    move("a", 90, "Page 90");
    saver.leave();
    await pass();
    expect(toasts).toHaveLength(1);
    saver.keep();
    expect(toasts).toEqual([]);
  });

  it("keeps its entry when the next one is undone", async () => {
    const { saver, move, sent, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    saver.keep();
    move("b", 120);
    await untilUndo();
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old", "a"]);
    expect(sent).toEqual(["add a", "add b", "remove b"]);
  });
});

describe("waiting for a move", () => {
  it("ends its undo and resolves once it is saved", async () => {
    const { saver, move, pages, pass } = setup();
    move("a", 90);
    await saver.arrive();
    expect([...pages.keys()]).toEqual(["old", "a"]);
    await pass(10_000);
    expect(saver.view().phase).toBe("idle");
  });

  it("rejects when it fails, which is still there to try again", async () => {
    const { saver, move, add, pages, pass, untilUndo } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    const arrived = saver.arrive();
    await expect(arrived).rejects.toThrow(PlaceNotSaved);
    await expect(arrived).rejects.toMatchObject({
      reason: new Error("offline"),
    });
    await pass();
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });

    saver.press();
    await untilUndo();
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old"]);
  });

  it("rejects when its undo fails, which can still be tried again", async () => {
    const { saver, move, remove, pages, toasts, pass, untilUndo } = setup();
    move("a", 90, "Page 90");
    await untilUndo();
    remove.mockImplementationOnce(offline);
    saver.press();
    await expect(saver.arrive()).rejects.toThrow(PlaceNotSaved);
    await pass();
    expect(saver.view().phase).toBe("failed");
    saver.leave();
    expect(toasts).toMatchObject([{ message: "Page 90", undo: {} }]);
    expect([...pages.keys()]).toEqual(["old", "a"]);
  });

  it("tries one again that had failed before", async () => {
    const { saver, move, add, pages, pass } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    await pass();
    await saver.arrive();
    expect([...pages.keys()]).toEqual(["old", "a"]);
  });

  it("does not wait for one that the server has refused", async () => {
    const { saver, move, add, pass } = setup();
    add.mockImplementationOnce(() => Promise.reject(new Error("refused")));
    move("a", 90);
    await expect(saver.arrive()).rejects.toThrow(PlaceNotSaved);
    await pass();
    await saver.arrive();
    expect(add).toHaveBeenCalledTimes(1);
  });

  it("rejects when it would not count, without a reason", async () => {
    const { saver, move, isOutranked, sent } = setup();
    isOutranked.mockResolvedValueOnce(true);
    move("a", 30);
    await expect(saver.arrive()).rejects.toMatchObject({ reason: null });
    expect(sent).toEqual([]);
    await saver.arrive();
  });

  it("answers with the last page instead of telling of the finish", async () => {
    const { saver, move, finished } = setup();
    move("a", 300);
    await expect(saver.arrive()).resolves.toEqual({
      entry: at("a", 300),
      state: { status: "read" },
    });
    expect(finished).not.toHaveBeenCalled();
  });

  it("answers with the last page until the screen shows the finish", async () => {
    const { saver, move, finished, pass } = setup();
    const refreshed = Promise.withResolvers<void>();
    saver.update({ refresh: () => refreshed.promise });
    move("a", 300);
    await pass();
    expect(finished).toHaveBeenCalledOnce();
    const last = { entry: at("a", 300), state: { status: "read" } };
    await expect(saver.arrive()).resolves.toEqual(last);
    refreshed.resolve();
    await pass();
    await expect(saver.arrive()).resolves.toBeNull();
  });

  it("tells of the finish when the last page is tried again by hand", async () => {
    const { saver, move, add, finished, pass } = setup();
    add.mockImplementationOnce(() => Promise.reject(new Error("refused")));
    move("a", 300);
    await pass();
    await saver.arrive();
    saver.press();
    await pass();
    expect(finished).toHaveBeenCalledOnce();
  });

  it("does not mind that one failed which the last one replaces", async () => {
    const { saver, move, add, pages, pass } = setup();
    const answer = Promise.withResolvers<never>();
    add.mockReturnValueOnce(answer.promise);
    move("a", 90);
    await pass();
    move("b", 120);
    const arrived = saver.arrive();
    answer.reject(new Error("offline"));
    await arrived;
    expect([...pages.keys()]).toEqual(["old", "b"]);
  });
});

describe("one that failed, when its place is saved in another way", () => {
  it("is given up before whatever waits goes on", async () => {
    const { saver, move, add, server, pages, sent, saved, pass } = setup();
    // It arrived, but the answer was lost.
    add.mockImplementationOnce(async (entry) => {
      await server.add(entry);
      return offline();
    });
    move("a", 90);
    await pass();
    saver.giveUp();
    await expect(saver.arrive()).resolves.toBeNull();
    expect(sent).toEqual(["add a", "remove a"]);
    expect([...pages]).toEqual([["old", 60]]);
    expect(saver.view().phase).toBe("idle");
    // So that it is not typed there any more.
    expect(saved.mock.calls).toEqual([[90]]);
  });

  it("is waited for while it is under way", async () => {
    const { saver, move, add, pages, pass } = setup();
    const answer = Promise.withResolvers<null>();
    add.mockReturnValueOnce(answer.promise);
    move("a", 90);
    await pass();
    saver.giveUp();
    const arrived = saver.arrive();
    answer.reject(new Error("offline"));
    await expect(arrived).rejects.toBeInstanceOf(PlaceNotSaved);
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });
    expect([...pages]).toEqual([["old", 60]]);
  });

  it("is neither tried again nor given up before that", async () => {
    const { saver, move, add, sent, pages, pass } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    await pass();
    await expect(saver.arrive({ retries: false })).resolves.toBeNull();
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });
    expect(sent).toEqual([]);
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old", "a"]);
  });

  it("still tries an undo again that failed", async () => {
    const { saver, move, remove, pages, pass, untilUndo } = setup();
    move("a", 90);
    await untilUndo();
    remove.mockImplementationOnce(offline);
    saver.press();
    await pass();
    expect(saver.view().phase).toBe("failed");
    await saver.arrive({ retries: false });
    expect([...pages]).toEqual([["old", 60]]);
  });
});

describe("a move that would not count", () => {
  it("is not sent, and the one before can still be undone", async () => {
    const setUp = setup();
    const { saver, move, isOutranked, outranked, pages, untilUndo } = setUp;
    const { pass, saved } = setUp;
    move("a", 90);
    await untilUndo();
    isOutranked.mockResolvedValueOnce(true);
    move("b", 30);
    await pass();
    expect(isOutranked).toHaveBeenLastCalledWith(["a"]);
    expect(outranked.mock.calls).toEqual([[at("b", 30)]]);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saver.view()).toMatchObject({ phase: "undo", to: null });
    saver.press();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
  });

  it("is told after the page was left too", async () => {
    const { saver, move, isOutranked, outranked, toasts, pass } = setup();
    isOutranked.mockResolvedValueOnce(true);
    move("a", 30, "Page 30");
    saver.leave();
    await pass(10_000);
    expect(outranked).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([]);
  });

  it("is skipped when another one follows before it is sent", async () => {
    const setUp = setup();
    const { saver, move, isOutranked, outranked, sent, pages } = setUp;
    const { pass, untilUndo } = setUp;
    const checked = Promise.withResolvers<boolean>();
    isOutranked.mockReturnValueOnce(checked.promise);
    move("a", 30);
    await pass();
    move("b", 90);
    checked.resolve(true);
    await untilUndo();
    expect(outranked).not.toHaveBeenCalled();
    expect(sent).toEqual(["add b"]);
    saver.press();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
  });
});

describe("the last page", () => {
  it("closes what it was typed into before it is confirmed", async () => {
    const { move, saved, finished, pass } = setup();
    move("a", 300);
    await pass();
    expect(saved.mock.calls).toEqual([[300]]);
    expect(saved.mock.invocationCallOrder[0]).toBeLessThan(
      finished.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("finishes the book, whose own message has the undo", async () => {
    const { saver, move, pages, finished, toasts, pass, untilUndo } = setup();
    move("a", 90, "Page 90");
    await untilUndo();
    move("b", 300, "Page 300");
    await pass();
    expect(finished).toHaveBeenCalledWith({ status: "read" });
    expect(saver.view().phase).toBe("idle");
    // Undoing the finish deletes its entry, which leads back to this one.
    expect([...pages.keys()]).toEqual(["old", "a", "b"]);
    saver.leave();
    await pass(10_000);
    expect(toasts).toEqual([]);
  });
});

describe("when the browser's page goes away", () => {
  it("sends everything at once instead of in turn", async () => {
    const { saver, move, add, remove, isOutranked, pass } = setup();
    const never = new Promise<never>(() => {});
    add.mockReturnValue(never);
    remove.mockReturnValue(never);
    move("a", 90);
    await pass();
    isOutranked.mockReturnValueOnce(never);
    move("b", 75);
    await pass();
    expect(add).toHaveBeenCalledTimes(1);

    saver.hurry();
    await pass();
    expect(isOutranked).toHaveBeenLastCalledWith(["a"], true);
    expect(add.mock.lastCall?.[0]).toEqual(at("b", 75));
    expect(remove.mock.calls).toEqual([["a"]]);
  });

  it("goes on in turn when the page comes back", async () => {
    const { saver, move, add, pass } = setup();
    saver.hurry();
    add.mockReturnValue(new Promise(() => {}));
    move("a", 90);
    await pass();
    move("b", 75);
    await pass();
    expect(add).toHaveBeenCalledTimes(1);
  });
});

describe("when the page is left", () => {
  it("says nothing about a book that is no longer read", async () => {
    const { saver, move, toasts, pass, untilUndo } = setup();
    move("a", 90, "Page 90");
    await untilUndo();
    saver.drop();
    await pass(10_000);
    expect(toasts).toEqual([]);
  });

  it("offers the undo in a message", async () => {
    const { saver, move, pages, toasts, pass } = setup();
    move("a", 90, "Dune: Page 90 of 300");
    saver.leave();
    await pass();
    expect(toasts).toMatchObject([
      { message: "Dune: Page 90 of 300", undo: { ms: actionTimes.undo } },
    ]);
    toasts[0]?.undo?.onClick();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
  });

  it("says that it failed", async () => {
    const { saver, move, add, toasts, pass } = setup();
    add.mockImplementationOnce(offline);
    move("a", 90);
    saver.leave();
    await pass();
    expect(toasts).toEqual([{ message: "Refused: offline", tone: "error" }]);
  });
});
