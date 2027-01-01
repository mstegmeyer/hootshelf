import { actionTimes } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Snack } from "./snackbar.tsx";
import { type ActionOptions, createButtonAction } from "./use-action.ts";

const shown = vi.hoisted(() => [] as Snack[]);
const reader = vi.hoisted(() => ({ isOn: false }));

vi.mock("./snackbar.tsx", () => ({
  showSnackbar: (snack: Snack) => shown.push(snack),
}));
vi.mock("./screen-reader.ts", () => ({ isScreenReaderOn: () => reader.isOn }));
vi.mock("expo-router", () => ({ useNavigation: vi.fn() }));
vi.mock("../server/call.ts", () => ({ useErrorMessage: vi.fn() }));

beforeEach(() => {
  shown.length = 0;
  reader.isOn = false;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const drawnWith = (options: ActionOptions<string>) => ({
  options,
  undoLabel: "Undo",
  retryLabel: "Try again",
  errorMessage: (error: Error) => `Sorry: ${error.message}`,
});

const answered = () => vi.advanceTimersByTimeAsync(0);
const offline = () => Promise.reject(new Error("offline"));

describe("a button that is gone", () => {
  it("leaves its message with Undo at the bottom", async () => {
    const undo = vi.fn(async () => {});
    const action = createButtonAction(
      drawnWith({ run: async () => "loan", undo, gone: "Returned" }),
    );
    action.press();
    await answered();
    action.leave();
    expect(shown).toEqual([
      {
        message: "Returned",
        action: { label: "Undo", onPress: expect.any(Function) },
        undoMs: actionTimes.undo,
      },
    ]);
    shown[0]?.action?.onPress();
    await answered();
    expect(undo).toHaveBeenCalledExactlyOnceWith("loan");
    expect(shown).toHaveLength(1);
  });

  it("says why that Undo failed and offers it again as long", async () => {
    const undo = vi
      .fn(async () => {})
      .mockImplementationOnce(offline)
      .mockImplementationOnce(offline);
    const action = createButtonAction(
      drawnWith({
        run: async () => "loan",
        undo,
        undoMs: 10_000,
        gone: "Returned",
      }),
    );
    action.press();
    await answered();
    action.leave();
    expect(shown[0]?.undoMs).toBe(10_000);
    for (const tries of [1, 2]) {
      shown.at(-1)?.action?.onPress();
      await answered();
      expect(undo).toHaveBeenCalledTimes(tries);
      expect(shown.at(-1)).toEqual({
        message: "Sorry: offline",
        tone: "error",
        action: { label: "Try again", onPress: expect.any(Function) },
        undoMs: 10_000,
      });
    }
    shown.at(-1)?.action?.onPress();
    await answered();
    expect(undo).toHaveBeenCalledTimes(3);
    expect(shown).toHaveLength(3);
  });

  it("does not offer again what was refused for good", async () => {
    const action = createButtonAction(
      drawnWith({
        run: async () => "loan",
        undo: () => Promise.reject(new Error("lent again")),
        gone: "Returned",
        isFinal: ({ message }) => message === "lent again",
      }),
    );
    action.press();
    await answered();
    action.leave();
    shown[0]?.action?.onPress();
    await answered();
    expect(shown[1]).toEqual({
      message: "Sorry: lent again",
      tone: "error",
    });
  });

  it("leaves nothing without a message", async () => {
    const action = createButtonAction(
      drawnWith({ run: async () => "loan", undo: async () => {} }),
    );
    action.press();
    await answered();
    action.leave();
    expect(shown).toEqual([]);
  });

  it("tells a failure even without a message", async () => {
    const action = createButtonAction(drawnWith({ run: offline }));
    action.press();
    action.leave();
    await answered();
    expect(shown).toEqual([{ message: "Sorry: offline", tone: "error" }]);
  });
});

it("starts over and says why at the bottom when trying again cannot help", async () => {
  const action = createButtonAction(
    drawnWith({
      run: () => Promise.reject(new Error("no such loan")),
      isFinal: ({ message }) => message === "no such loan",
    }),
  );
  action.press();
  await answered();
  expect(shown).toEqual([{ message: "Sorry: no such loan", tone: "error" }]);
  await vi.advanceTimersByTimeAsync(actionTimes.done);
  expect(action.view()).toEqual({ phase: "idle", error: null });
});

describe("while a screen reader is on", () => {
  const setup = () => {
    const settled = vi.fn();
    const action = createButtonAction(
      drawnWith({ run: async () => "loan", undo: async () => {}, settled }),
    );
    return { action, settled, phase: () => action.view().phase };
  };
  const pressed = async ({ action }: ReturnType<typeof setup>) => {
    action.press();
    await vi.advanceTimersByTimeAsync(actionTimes.done);
  };

  it("offers the undo until another button is pressed", async () => {
    reader.isOn = true;
    const [first, second] = [setup(), setup()];
    await pressed(first);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(first.phase()).toBe("undo");
    await pressed(second);
    expect([first.phase(), second.phase()]).toEqual(["idle", "undo"]);
    expect(first.settled).toHaveBeenCalledOnce();
    expect(second.settled).not.toHaveBeenCalled();
  });

  it("does not offer it where another button was pressed or the screen left meanwhile", async () => {
    reader.isOn = true;
    const [first, second] = [setup(), setup()];
    first.action.press();
    await pressed(second);
    expect([first.phase(), second.phase()]).toEqual(["idle", "undo"]);
    expect(first.settled).toHaveBeenCalledOnce();

    first.action.press();
    first.action.endOffer();
    await vi.advanceTimersByTimeAsync(actionTimes.done);
    expect(first.phase()).toBe("idle");
  });

  it("offers it as long as ever without one", async () => {
    const [first, second] = [setup(), setup()];
    await pressed(first);
    await pressed(second);
    expect(first.phase()).toBe("undo");
    await vi.advanceTimersByTimeAsync(actionTimes.undo);
    expect([first.phase(), second.phase()]).toEqual(["idle", "idle"]);
  });
});

describe("what it was last drawn with", () => {
  it("runs the newest action", async () => {
    const [first, second] = [vi.fn(async () => "a"), vi.fn(async () => "b")];
    const action = createButtonAction(drawnWith({ run: first }));
    action.drawn(drawnWith({ run: second }));
    action.press();
    await answered();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it("keeps the last undo and its message once they are no longer given", async () => {
    const run = async () => "loan";
    const [first, last] = [vi.fn(async () => {}), vi.fn(async () => {})];
    const action = createButtonAction(
      drawnWith({ run, undo: first, gone: "Returned" }),
    );
    action.drawn(drawnWith({ run, undo: last, gone: "Given back" }));
    action.press();
    await answered();
    action.drawn(drawnWith({ run }));
    action.leave();
    expect(shown[0]?.message).toBe("Given back");
    shown[0]?.action?.onPress();
    await answered();
    expect(first).not.toHaveBeenCalled();
    expect(last).toHaveBeenCalledOnce();
  });

  it("keeps the time for the undo it began with", () => {
    const run = async () => "loan";
    const undo = async () => {};
    const action = createButtonAction(drawnWith({ run, undo, undoMs: 10_000 }));
    action.drawn(drawnWith({ run, undo, undoMs: 1 }));
    expect(action.undoMs).toBe(10_000);
    expect(createButtonAction(drawnWith({ run, undo })).undoMs).toBe(
      actionTimes.undo,
    );
  });

  it("has no time for an undo that there is not", () => {
    const action = createButtonAction(drawnWith({ run: async () => "loan" }));
    expect(action.undoMs).toBeUndefined();
  });
});

describe("a `settled` that throws", () => {
  it.each([
    ["done", undefined],
    ["undone", async () => {}],
  ])("leaves the button at %s and is reported", async (phase, undo) => {
    const mistake = new Error("no list");
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    const settled = () => {
      throw mistake;
    };
    const run = async () => "loan";
    const action = createButtonAction(
      drawnWith(undo ? { run, undo, settled } : { run, settled }),
    );
    action.press();
    await answered();
    if (undo) {
      await vi.advanceTimersByTimeAsync(actionTimes.done);
      action.press();
      await answered();
    }
    expect(action.view()).toEqual({ phase, error: null });
    expect(reported).toHaveBeenCalledExactlyOnceWith(mistake);
  });
});
