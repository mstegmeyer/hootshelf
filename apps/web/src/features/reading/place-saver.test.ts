import { actionTimes } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastOptions } from "../../components/ui/toast";
import { createPlaceSaver, type Entry } from "./place-saver";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const today = "2026-12-31";
const at = (id: string, page: number): Entry => ({ id, date: today, page });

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
      return { current: { status: page === 300 ? "read" : "reading" } };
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
  const saver = createPlaceSaver({
    add,
    remove,
    refresh: async () => {},
    saved,
    finished,
    toast: (options) => void toasts.push(options),
    errorMessage: (error) => `Refused: ${error.message}`,
    retryLabel: "Try again",
  });
  const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const untilUndo = () => pass(1500);
  return {
    ...{ saver, add, remove, server, pages, sent, toasts, saved, finished },
    ...{ pass, untilUndo },
  };
};

const offline = () => Promise.reject(new Error("offline"));

describe("one move", () => {
  it("is saved and taken back by deleting its entry", async () => {
    const { saver, pages, saved, pass, untilUndo } = setup();
    saver.save(at("a", 90), "Page 90");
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
    const { saver, pass } = setup();
    const refreshed = Promise.withResolvers<void>();
    saver.update({ refresh: () => refreshed.promise });
    saver.save(at("a", 90), "");
    await pass();
    expect(saver.view()).toMatchObject({ phase: "done", to: 90 });
    refreshed.resolve();
    await pass();
    expect(saver.view().to).toBeNull();
  });

  it("stays there when it fails, and is tried again under its id", async () => {
    const { saver, add, sent, pass } = setup();
    add.mockImplementationOnce(offline);
    saver.save(at("a", 90), "");
    await pass();
    expect(saver.view()).toMatchObject({ phase: "failed", to: 90 });
    saver.press();
    expect(saver.view()).toMatchObject({ isUndoing: false, isPressed: true });
    await pass();
    expect(saver.view().phase).toBe("done");
    expect(sent).toEqual(["add a"]);
  });

  it("goes back when a failed one is given up", async () => {
    const { saver, add, toasts, pass } = setup();
    add.mockImplementationOnce(offline);
    saver.save(at("a", 90), "");
    await pass();
    saver.forget();
    expect(saver.view()).toMatchObject({ phase: "idle", to: null });
    expect(toasts).toEqual([]);
  });
});

describe("a move shortly after another", () => {
  it("replaces its entry, and Undo goes back to its place", async () => {
    const { saver, pages, pass, untilUndo } = setup();
    saver.save(at("a", 90), "");
    await untilUndo();
    expect(saver.replaces()).toEqual(["a"]);
    saver.save(at("b", 75), "");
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
    const { saver, sent, pass, untilUndo } = setup();
    saver.save(at("a", 90), "");
    await pass();
    saver.save(at("b", 120), "");
    await untilUndo();
    saver.press();
    await pass();
    expect(sent).toEqual(["add a", "add b", "remove a", "add a", "remove b"]);
  });

  it("waits for the first one, which says nothing more", async () => {
    const { saver, server, add, sent, toasts, pass } = setup();
    const answer = Promise.withResolvers<void>();
    add.mockImplementationOnce(async (entry) => {
      await answer.promise;
      return server.add(entry);
    });
    saver.save(at("a", 90), "Page 90");
    await pass();
    saver.save(at("b", 120), "Page 120");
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
    const { saver, add, pages, toasts, pass, untilUndo } = setup();
    add.mockImplementationOnce(offline);
    saver.save(at("a", 90), "");
    await pass();
    saver.save(at("b", 120), "");
    await untilUndo();
    saver.press();
    await pass();
    expect([...pages]).toEqual([["old", 60]]);
    expect(toasts).toEqual([]);
  });

  it("removes what the one before could not", async () => {
    const { saver, remove, pages, pass, untilUndo } = setup();
    saver.save(at("a", 90), "");
    await untilUndo();
    remove.mockImplementationOnce(offline);
    saver.save(at("b", 75), "");
    await pass();
    expect(saver.view().phase).toBe("failed");
    saver.save(at("c", 70), "");
    await pass();
    expect([...pages.keys()]).toEqual(["old", "c"]);
  });

  it("leaves the entry alone once its undo is over", async () => {
    const { saver, pages, pass, untilUndo } = setup();
    saver.save(at("a", 90), "");
    await untilUndo();
    await pass(6000);
    expect(saver.view().phase).toBe("idle");
    expect(saver.replaces()).toEqual([]);
    saver.save(at("b", 120), "");
    await pass();
    expect([...pages.keys()]).toEqual(["old", "a", "b"]);
  });

  it("does not bring back what is being taken back", async () => {
    const { saver, pages, pass, untilUndo } = setup();
    saver.save(at("a", 90), "");
    await untilUndo();
    saver.press();
    saver.save(at("b", 70), "");
    await untilUndo();
    expect([...pages.keys()]).toEqual(["old", "b"]);
    saver.press();
    await pass();
    expect([...pages.keys()]).toEqual(["old"]);
  });
});

describe("the last page", () => {
  it("finishes the book, whose own message has the undo", async () => {
    const { saver, pages, finished, toasts, pass, untilUndo } = setup();
    saver.save(at("a", 90), "Page 90");
    await untilUndo();
    saver.save(at("b", 300), "Page 300");
    await pass();
    expect(finished).toHaveBeenCalledWith({ current: { status: "read" } });
    expect(saver.view().phase).toBe("idle");
    // Undoing the finish deletes its entry, which leads back to this one.
    expect([...pages.keys()]).toEqual(["old", "a", "b"]);
    saver.leave();
    await pass(10_000);
    expect(toasts).toEqual([]);
  });
});

describe("when the page is left", () => {
  it("offers the undo in a message", async () => {
    const { saver, pages, toasts, pass } = setup();
    saver.save(at("a", 90), "Dune: Page 90 of 300");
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
    const { saver, add, toasts, pass } = setup();
    add.mockImplementationOnce(offline);
    saver.save(at("a", 90), "");
    saver.leave();
    await pass();
    expect(toasts).toEqual([{ message: "Refused: offline", tone: "error" }]);
  });
});
