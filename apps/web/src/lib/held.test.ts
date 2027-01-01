import { notifyManager, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastOptions } from "../components/ui/toast";
import { ApiError } from "./api";
import { createHeldDeletions, type HoldOptions } from "./held";
import { createAppQueryClient } from "./query-client";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const setup = () => {
  const signedOut = vi.fn();
  const reported = vi.fn();
  vi.stubGlobal("reportError", reported);
  const queryClient = createAppQueryClient(signedOut);
  const deletions = createHeldDeletions(queryClient);
  const toasts: ToastOptions[] = [];
  const closeToast = vi.fn();
  const send = vi.fn<HoldOptions["send"]>(async () => null);
  const refresh = vi.fn(async (): Promise<unknown> => null);
  const hold = (options: Partial<HoldOptions> = {}) =>
    deletions.hold(
      { keys: ["genre:1"], name: "Crime", send, refresh, ...options },
      {
        toast: (options) => {
          toasts.push(options);
          return closeToast;
        },
        errorMessage: (error) => `Refused: ${error.message}`,
        notDeleted: (name, reason) => `${name} stays. ${reason}`,
      },
    );
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** Until a deletion was sent and the pages were told, which takes a timer. */
  const passAll = () => pass(10_001);
  return {
    queryClient,
    deletions,
    toasts,
    closeToast,
    send,
    refresh,
    hold,
    pass,
    passAll,
    signedOut,
    reported,
  };
};

describe("sending", () => {
  it("keeps the thing away until the lists are fetched again", async () => {
    const { deletions, send, refresh, hold, pass } = setup();
    const refreshed = Promise.withResolvers<void>();
    refresh.mockReturnValue(refreshed.promise);
    hold();
    await pass(9_999);
    expect(send).not.toHaveBeenCalled();
    await pass(1);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      { keepalive: true },
      { leaving: false },
    );
    expect(refresh).toHaveBeenCalledOnce();
    expect(deletions.keys().has("genre:1")).toBe(true);
    refreshed.resolve();
    await pass(1);
    expect(deletions.keys().size).toBe(0);
  });

  it("keeps the thing away until the pages show the new lists", async () => {
    const { queryClient, deletions, hold, pass, passAll } = setup();
    let genres = ["crime", "horror"];
    const queryKey = ["genres"];
    const list = new QueryObserver(queryClient, {
      queryKey,
      queryFn: async () => genres,
    });
    const shown: { genres: string[] | undefined; isHeld: boolean }[] = [];
    // As `useQuery` subscribes a page.
    list.subscribe(
      notifyManager.batchCalls(({ data }) =>
        shown.push({ genres: data, isHeld: deletions.keys().has("genre:1") }),
      ),
    );
    await pass(0);
    hold({ refresh: () => queryClient.refetchQueries({ queryKey }) });
    genres = ["horror"];
    await passAll();
    expect(shown.at(-1)).toEqual({ genres: ["horror"], isHeld: true });
    expect(deletions.keys().size).toBe(0);
  });

  it("counts as done when the thing is gone already", async () => {
    const { deletions, toasts, send, refresh, hold, passAll } = setup();
    send.mockRejectedValue(new ApiError(404, "not_found", "Not found"));
    hold();
    await passAll();
    expect(toasts).toEqual([]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(deletions.keys().size).toBe(0);
  });

  it("lets signing out wait for the answers, not for the lists", async () => {
    const { deletions, send, refresh, hold, pass } = setup();
    const answers = [
      Promise.withResolvers<void>(),
      Promise.withResolvers<void>(),
    ];
    for (const { promise } of answers) send.mockReturnValueOnce(promise);
    refresh.mockReturnValue(new Promise(() => {}));
    const flushed = vi.fn();
    hold();
    await pass(10_000);
    hold({ keys: ["genre:2"] });
    void deletions.flush().then(flushed);
    await pass(0);
    expect(send).toHaveBeenCalledTimes(2);
    answers[1]?.resolve();
    await pass(0);
    expect(flushed).not.toHaveBeenCalled();
    answers[0]?.resolve();
    await pass(0);
    expect(flushed).toHaveBeenCalledOnce();
  });

  it("starts before the page is gone when it is left", async () => {
    const { deletions, send, hold } = setup();
    hold();
    void deletions.flush({ leaving: true });
    // A page that is left still runs what is due at once, but no timer.
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      { keepalive: true },
      { leaving: true },
    );
  });

  it("does not call a deletion refused when only the lists fail", async () => {
    const { deletions, toasts, refresh, hold, passAll, reported } = setup();
    const broken = new Error("broken");
    refresh.mockRejectedValue(broken);
    hold();
    await passAll();
    expect(toasts).toEqual([]);
    expect(reported).toHaveBeenCalledExactlyOnceWith(broken);
    expect(deletions.keys().size).toBe(0);
  });
});

describe("a refusal", () => {
  it("names the thing and says why, and shows it as the server has it", async () => {
    const { deletions, toasts, send, refresh, hold, pass } = setup();
    send.mockRejectedValue(new Error("lent"));
    // Trying to reach a server that is away must not hold up the reason.
    refresh.mockReturnValue(new Promise(() => {}));
    hold();
    await pass(10_000);
    expect(toasts).toEqual([
      { message: "Crime stays. Refused: lent", tone: "error" },
    ]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(deletions.keys().size).toBe(0);
  });

  it("can be put into the feature's own words", async () => {
    const { toasts, send, hold, pass } = setup();
    send.mockRejectedValue(new ApiError(409, "copy_lent", "lent"));
    const errorMessage = (error: Error) =>
      error instanceof ApiError && error.code === "copy_lent"
        ? "It is lent out."
        : "";
    hold({ errorMessage });
    await pass(10_000);
    expect(toasts).toMatchObject([{ message: "Crime stays. It is lent out." }]);
  });

  it("leads to the sign-in page when the session has expired", async () => {
    const { send, hold, pass, signedOut } = setup();
    send.mockRejectedValue(new ApiError(401, "unauthorized", "expired"));
    hold();
    await pass(10_000);
    expect(signedOut).toHaveBeenCalledOnce();
  });
});

describe("a message at the bottom", () => {
  it("offers to take everything back, also what overlaps", async () => {
    const { deletions, toasts, send, hold, pass } = setup();
    hold({ keys: ["book:1", "book:2"], message: "2 books removed" });
    hold({ keys: ["book:3", "book:2"], message: "2 books removed" });
    expect(toasts).toMatchObject([
      { message: "2 books removed", undo: { ms: 10_000 } },
      { message: "2 books removed", undo: { ms: 10_000 } },
    ]);
    toasts[1]?.undo?.onClick();
    expect(deletions.keys().size).toBe(0);
    await pass(10_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("is not shown again by a double click", () => {
    const { toasts, hold } = setup();
    hold({ message: "Book removed" });
    hold({ message: "Book removed" });
    expect(toasts).toHaveLength(1);
  });

  it("goes when all of it was taken back elsewhere", () => {
    const { deletions, closeToast, hold } = setup();
    hold({ keys: ["genre:1"] });
    hold({ keys: ["book:1", "book:2"], message: "2 books removed" });
    deletions.undo("genre:1");
    expect(closeToast).not.toHaveBeenCalled();
    deletions.undo("book:2");
    expect(closeToast).toHaveBeenCalledOnce();
  });

  it("can be said of the thing in its place too, with what it went with last", () => {
    const { deletions, hold } = setup();
    hold({ keys: ["book:1"], message: "1 book removed" });
    deletions.undo("book:1");
    hold({ keys: ["book:1", "book:2"], message: "2 books removed" });
    expect(deletions.messageOf("book:1")).toBe("2 books removed");
  });

  it("goes the moment the deletion is sent, and is too late from then on", async () => {
    const { deletions, toasts, closeToast, send, hold, pass } = setup();
    send.mockReturnValue(new Promise(() => {}));
    hold({ message: "Book removed" });
    await pass(9_999);
    expect(closeToast).not.toHaveBeenCalled();
    await pass(1);
    expect(closeToast).toHaveBeenCalledOnce();
    toasts[0]?.undo?.onClick();
    void deletions.flush({ leaving: true });
    await pass(20_000);
    expect(deletions.keys().has("genre:1")).toBe(true);
    expect(send).toHaveBeenCalledOnce();
  });
});

it("knows how long a thing can still be taken back", async () => {
  const { deletions, hold, pass } = setup();
  hold();
  await pass(4_000);
  expect(deletions.msLeft("genre:1")).toBe(6_000);
  // Held together with another thing, it still goes with the first deletion.
  hold({ keys: ["genre:1", "genre:2"] });
  expect(deletions.msLeft("genre:1")).toBe(6_000);
  expect(deletions.msLeft("genre:2")).toBe(10_000);
});
