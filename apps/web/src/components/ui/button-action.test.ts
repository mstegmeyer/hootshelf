import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import { type ActionOptions, createButtonAction } from "./button-action";
import type { ToastOptions } from "./toast";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const takeBack = async (_loan: string): Promise<unknown> => null;

const setup = (options: Partial<ActionOptions<string>> = {}) => {
  const reported = vi.fn();
  vi.stubGlobal("reportError", reported);
  const toasts: ToastOptions[] = [];
  const given = {
    run: async () => "loan",
    undo: vi.fn(takeBack),
    gone: "Dune is back",
    toast: (options: ToastOptions) => void toasts.push(options),
    errorMessage: (error: Error) => `Refused: ${error.message}`,
    retryLabel: "Try again",
    ...options,
  };
  const action = createButtonAction<string>(given);
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const clickToast = async () => {
    const { undo, actions } = toasts.at(-1) ?? {};
    (undo ?? actions?.[0])?.onClick();
    await pass(0);
  };
  return { action, given, toasts, reported, pass, clickToast };
};

describe("when the button is gone", () => {
  it("says so with an undo, and tries a refused one again", async () => {
    const undo = vi.fn(takeBack).mockRejectedValueOnce(new Error("lent"));
    const { action, toasts, pass, clickToast } = setup({ undo });
    action.press();
    await pass(0);
    action.leave();
    expect(toasts).toMatchObject([
      { message: "Dune is back", undo: { ms: 6000 } },
    ]);
    await clickToast();
    expect(toasts[1]).toMatchObject({
      message: "Refused: lent",
      tone: "error",
      actions: [{ label: "Try again" }],
    });
    await clickToast();
    expect(undo).toHaveBeenCalledTimes(2);
    expect(toasts).toHaveLength(2);
  });

  it("can say it together with others, and takes all of them back", async () => {
    const undoAll = vi
      .fn(async (): Promise<unknown> => null)
      .mockRejectedValueOnce(new Error("offline"));
    const { action, toasts, pass, clickToast } = setup({
      gone: () => ({ message: "2 books are back", undo: undoAll }),
    });
    action.press();
    await pass(0);
    action.leave();
    expect(toasts).toMatchObject([
      { message: "2 books are back", undo: { ms: 6000 } },
    ]);
    await clickToast();
    expect(toasts[1]).toMatchObject({ message: "Refused: offline" });
    await clickToast();
    expect(undoAll).toHaveBeenCalledTimes(2);
  });

  it("does not offer to try again what was refused for good", async () => {
    const { action, toasts, pass, clickToast } = setup({
      undo: () => Promise.reject(new Error("gone")),
      isFinal: ({ message }) => message === "gone",
    });
    action.press();
    await pass(0);
    action.leave();
    await clickToast();
    expect(toasts[1]).toMatchObject({
      message: "Refused: gone",
      tone: "error",
    });
    expect(toasts[1]?.actions).toBeUndefined();
  });

  it("tells a failure, also when nothing else is said", async () => {
    const { action, toasts, pass } = setup({
      run: () => Promise.reject(new Error("offline")),
      undo: undefined,
      gone: undefined,
    });
    action.press();
    action.leave();
    await pass(0);
    expect(toasts).toEqual([{ message: "Refused: offline", tone: "error" }]);
  });
});

describe("a `settled` that throws", () => {
  const broken = new Error("broken");
  const settled = () => {
    throw broken;
  };

  it("does not make an undo from the message count as failed", async () => {
    const { action, given, toasts, reported, pass, clickToast } = setup({
      settled,
    });
    action.press();
    await pass(0);
    action.leave();
    expect(reported).toHaveBeenCalledExactlyOnceWith(broken);
    await clickToast();
    expect(given.undo).toHaveBeenCalledOnce();
    expect(toasts).toHaveLength(1);
    expect(reported).toHaveBeenCalledTimes(2);
  });

  it("leaves the button as it is, and is reported", async () => {
    const { action, reported, pass } = setup({ settled });
    action.press();
    await pass(1500);
    action.press();
    await pass(0);
    expect(action.view()).toEqual({ phase: "undone", error: null });
    expect(reported).toHaveBeenCalledExactlyOnceWith(broken);
  });
});

describe("later renders", () => {
  it("run and settle with the newest functions", async () => {
    const { action, given, pass } = setup();
    const run = vi.fn(async () => "newer loan");
    const settled = vi.fn();
    action.update({ ...given, run, settled, undo: undefined });
    action.press();
    await pass(1500 + 6000);
    expect(run).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledExactlyOnceWith("newer loan");
  });

  it("keep the undo and its time when they come without one", async () => {
    const { action, given, pass } = setup();
    action.press();
    await pass(1500);
    const newer = vi.fn(takeBack);
    action.update({ ...given, undo: newer });
    action.update({ ...given, undo: undefined, gone: undefined });
    expect(action.view().phase).toBe("undo");
    expect(action.undoMs).toBe(6000);
    action.press();
    await pass(0);
    expect(newer).toHaveBeenCalledExactlyOnceWith("loan");
    expect(given.undo).not.toHaveBeenCalled();
    expect(action.view().phase).toBe("undone");
  });
});

it("takes a message for later only together with an undo", () => {
  type Run = { run(): Promise<string> };
  type Undo = { undo(loan: string): Promise<unknown> };
  expectTypeOf<Run & Undo & { gone: string }>().toExtend<
    ActionOptions<string>
  >();
  expectTypeOf<Run & { gone: string }>().not.toExtend<ActionOptions<string>>();
});
