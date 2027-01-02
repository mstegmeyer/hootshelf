import { describe, expect, it, vi } from "vitest";
import { createAction } from "./action.ts";
import { fakeClock } from "./test/fake-clock.ts";

const setup = (
  run: () => Promise<string>,
  undo?: () => Promise<unknown>,
  undoMs?: number,
  answers?: {
    canUndo?(result: string): boolean;
    isFinal?(error: Error): boolean;
    runsOut?(): boolean;
  },
) => {
  const clock = fakeClock();
  const calls = { settled: vi.fn(), left: vi.fn(), failedAway: vi.fn() };
  const action = createAction({
    run,
    undo,
    undoMs,
    ...answers,
    ...calls,
    clock,
  });
  return { clock, calls, action };
};

describe("pressing", () => {
  it("shows the ring only for a slow answer, then done, undo and idle", async () => {
    const answer = Promise.withResolvers<string>();
    const { clock, calls, action } = setup(
      () => answer.promise,
      async () => {},
    );
    action.press();
    expect(action.view().phase).toBe("pressed");
    await clock.advance(299);
    expect(action.view().phase).toBe("pressed");
    await clock.advance(1);
    expect(action.view().phase).toBe("working");
    answer.resolve("loan");
    await clock.advance(0);
    expect(action.view().phase).toBe("done");
    await clock.advance(1500);
    expect(action.view().phase).toBe("undo");
    expect(calls.settled).not.toHaveBeenCalled();
    await clock.advance(6000);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
  });

  it("is settled with the answer when there is nothing to undo", async () => {
    const { clock, calls, action } = setup(async () => "loan");
    action.press();
    await clock.advance(1499);
    expect(action.view().phase).toBe("done");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    await clock.advance(1);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledOnce();
  });

  it("runs once for a double click and does not undo", async () => {
    const run = vi.fn(async () => "loan");
    const undo = vi.fn(async () => {});
    const { clock, action } = setup(run, undo);
    action.press();
    action.press();
    await clock.advance(0);
    action.press();
    await clock.advance(1499);
    expect(run).toHaveBeenCalledOnce();
    expect(undo).not.toHaveBeenCalled();
  });

  it("keeps a failure until the next press, which tries the same step again", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue("loan");
    const { clock, calls, action } = setup(run);
    action.press();
    await clock.advance(60_000);
    expect(action.view()).toEqual({
      phase: "failed",
      error: new Error("offline"),
    });
    action.press();
    await clock.advance(0);
    expect(action.view()).toEqual({ phase: "done", error: null });
    expect(calls.failedAway).not.toHaveBeenCalled();
  });

  it("fails when the action throws before it has a promise", async () => {
    const { clock, action } = setup(() => {
      throw new Error("no address");
    });
    action.press();
    await clock.advance(60_000);
    expect(action.view()).toEqual({
      phase: "failed",
      error: new Error("no address"),
    });
  });
});

describe("taking back", () => {
  it("takes the action back and says so, whatever is pressed meanwhile", async () => {
    const run = vi.fn(async () => "loan");
    const undo = vi.fn(async () => {});
    const { clock, calls, action } = setup(run, undo);
    action.press();
    await clock.advance(1500);
    action.press();
    action.press();
    await clock.advance(0);
    expect(undo).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(action.view().phase).toBe("undone");
    action.press();
    await clock.advance(1499);
    expect(action.view().phase).toBe("undone");
    expect(run).toHaveBeenCalledOnce();
    await clock.advance(1);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledOnce();
    action.press();
    await clock.advance(0);
    expect(run).toHaveBeenCalledTimes(2);
    expect(undo).toHaveBeenCalledOnce();
  });

  it("offers it for as long as it is told to", async () => {
    const { clock, action } = setup(
      async () => "loan",
      async () => {},
      10_000,
    );
    action.press();
    await clock.advance(1500 + 9999);
    expect(action.view().phase).toBe("undo");
    await clock.advance(1);
    expect(action.view().phase).toBe("idle");
  });

  it("does not end the offer while a slow undo is under way", async () => {
    const undone = Promise.withResolvers<void>();
    const { clock, calls, action } = setup(
      async () => "loan",
      () => undone.promise,
    );
    action.press();
    await clock.advance(1500 + 5999);
    action.press();
    await clock.advance(6000);
    expect(action.view().phase).toBe("working");
    expect(calls.settled).not.toHaveBeenCalled();
    undone.resolve();
    await clock.advance(0);
    expect(action.view().phase).toBe("undone");
    expect(calls.settled).toHaveBeenCalledOnce();
  });

  it("tries a failed undo again, not the action", async () => {
    const run = vi.fn(async () => "loan");
    const undo = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const { clock, calls, action } = setup(run, undo);
    action.press();
    await clock.advance(1500);
    action.press();
    await clock.advance(60_000);
    expect(action.view()).toEqual({
      phase: "failed",
      error: new Error("offline"),
    });
    expect(calls.settled).not.toHaveBeenCalled();
    action.press();
    await clock.advance(0);
    expect(run).toHaveBeenCalledOnce();
    expect(undo).toHaveBeenCalledTimes(2);
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(action.view()).toEqual({ phase: "undone", error: null });
  });
});

describe("an offer that does not run out", () => {
  const standing = async (runsOut: () => boolean) => {
    const setUp = setup(
      async () => "loan",
      async () => {},
      undefined,
      { runsOut },
    );
    setUp.action.press();
    await setUp.clock.advance(1500);
    return setUp;
  };

  it("stays until it is ended", async () => {
    const { clock, calls, action } = await standing(() => false);
    await clock.advance(600_000);
    expect(action.view().phase).toBe("undo");
    expect(calls.settled).not.toHaveBeenCalled();
    action.endOffer();
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.left).not.toHaveBeenCalled();
  });

  it("can be taken up as late", async () => {
    const { clock, action } = await standing(() => false);
    await clock.advance(600_000);
    action.press();
    action.endOffer();
    await clock.advance(0);
    expect(action.view().phase).toBe("undone");
  });

  it("is not made once it was ended before", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      async () => {},
      undefined,
      { runsOut: () => false },
    );
    const phases: string[] = [];
    action.subscribe(() => phases.push(action.view().phase));
    action.press();
    action.endOffer();
    await clock.advance(1500);
    expect(phases).toEqual(["pressed", "done", "idle"]);
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");

    action.press();
    await clock.advance(1500);
    expect(action.view().phase).toBe("undo");
  });

  it("is not ended for one that runs out by itself", async () => {
    const { clock, action } = await standing(() => true);
    action.endOffer();
    expect(action.view().phase).toBe("undo");
    await clock.advance(6000);
    expect(action.view().phase).toBe("idle");
  });
});

describe("leaving", () => {
  it("hands the undo on when the button goes away", async () => {
    const undo = vi.fn(async () => {});
    const { clock, calls, action } = setup(async () => "loan", undo);
    action.leave();
    expect(calls.left).not.toHaveBeenCalled();
    action.press();
    await clock.advance(0);
    action.leave();
    expect(calls.settled).toHaveBeenCalledOnce();
    await calls.left.mock.calls[0]?.[0]();
    expect(undo).toHaveBeenCalledOnce();
    expect(calls.settled).toHaveBeenCalledTimes(2);
  });

  it("changes nothing in idle, so the next press shows every step", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      async () => {},
    );
    const listener = vi.fn();
    const before = action.view();
    const unsubscribe = action.subscribe(listener);
    unsubscribe();
    action.leave();
    action.subscribe(listener);
    expect(action.view()).toBe(before);
    expect(listener).not.toHaveBeenCalled();

    action.press();
    await clock.advance(0);
    expect(action.view().phase).toBe("done");
    await clock.advance(1500);
    expect(action.view().phase).toBe("undo");
    expect(calls.left).not.toHaveBeenCalled();
  });

  it.each([
    ["pressed", 0],
    ["working", 300],
  ])(
    "hands the undo on once the answer is there after leaving while %s",
    async (phase, ms) => {
      const answer = Promise.withResolvers<string>();
      const undo = vi.fn(async () => {});
      const { clock, calls, action } = setup(() => answer.promise, undo);
      action.press();
      await clock.advance(ms);
      expect(action.view().phase).toBe(phase);
      action.leave();
      expect(calls.left).not.toHaveBeenCalled();
      answer.resolve("loan");
      await clock.advance(0);
      expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
      expect(calls.left).toHaveBeenCalledOnce();
      expect(action.view().phase).toBe("idle");
      await calls.left.mock.calls[0]?.[0]();
      expect(undo).toHaveBeenCalledExactlyOnceWith("loan");
      expect(calls.settled).toHaveBeenCalledTimes(2);
    },
  );

  it("hands nothing on when there is no undo", async () => {
    const { clock, calls, action } = setup(async () => "loan");
    action.press();
    action.leave();
    await clock.advance(10_000);
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.left).not.toHaveBeenCalled();
    expect(action.view().phase).toBe("idle");
  });

  it("does not settle again when the time of the offer would have been up", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      async () => {},
    );
    action.press();
    await clock.advance(1500);
    action.leave();
    await clock.advance(60_000);
    expect(calls.settled).toHaveBeenCalledOnce();
    expect(calls.left).toHaveBeenCalledOnce();
  });

  it("hands an undo on that failed on the button", async () => {
    const undo = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const { clock, calls, action } = setup(async () => "loan", undo);
    action.press();
    await clock.advance(1500);
    action.press();
    await clock.advance(0);
    action.leave();
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.failedAway).not.toHaveBeenCalled();
    await calls.left.mock.calls[0]?.[0]();
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it("runs a handed on undo once for a double click", async () => {
    const undone = Promise.withResolvers<void>();
    const undo = vi.fn(() => undone.promise);
    const { clock, calls, action } = setup(async () => "loan", undo);
    action.press();
    await clock.advance(0);
    action.leave();
    const takeBack = calls.left.mock.calls[0]?.[0];
    const clicks = [takeBack(), takeBack()];
    undone.resolve();
    await Promise.all(clicks);
    await takeBack();
    expect(undo).toHaveBeenCalledOnce();
    expect(calls.settled).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["rejects", () => Promise.reject(new Error("offline"))],
    [
      "throws",
      () => {
        throw new Error("offline");
      },
    ],
  ])("runs a handed on undo again after it %s", async (_, failing) => {
    const undo = vi.fn(async () => {}).mockImplementationOnce(failing);
    const { clock, calls, action } = setup(async () => "loan", undo);
    action.press();
    await clock.advance(0);
    action.leave();
    const takeBack = calls.left.mock.calls[0]?.[0];
    await expect(takeBack()).rejects.toThrow("offline");
    await takeBack();
    expect(undo).toHaveBeenCalledTimes(2);
    expect(calls.settled).toHaveBeenCalledTimes(2);
  });

  it("leaves the failure of a handed on undo to whoever called it", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      () => Promise.reject(new Error("offline")),
    );
    action.press();
    await clock.advance(0);
    action.leave();
    await expect(calls.left.mock.calls[0]?.[0]()).rejects.toThrow("offline");
    expect(calls.settled).toHaveBeenCalledOnce();
    expect(calls.failedAway).not.toHaveBeenCalled();
  });

  it("reports what fails after the button went away", async () => {
    const answer = Promise.withResolvers<string>();
    const { clock, calls, action } = setup(() => answer.promise);
    action.press();
    action.leave();
    answer.reject(new Error("offline"));
    await clock.advance(0);
    expect(calls.failedAway).toHaveBeenCalledExactlyOnceWith(
      new Error("offline"),
    );
    expect(calls.settled).not.toHaveBeenCalled();
    expect(action.view()).toEqual({ phase: "idle", error: null });
  });

  it("offers nothing when the button goes away after the undo", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      async () => {},
    );
    action.press();
    await clock.advance(1500);
    action.press();
    await clock.advance(0);
    action.leave();
    expect(action.view()).toEqual({ phase: "idle", error: null });
    await clock.advance(60_000);
    expect(calls.settled).toHaveBeenCalledOnce();
    expect(calls.left).not.toHaveBeenCalled();
  });

  it("settles an undo that finishes after the button went away", async () => {
    const undone = Promise.withResolvers<void>();
    const { clock, calls, action } = setup(
      async () => "loan",
      () => undone.promise,
    );
    action.press();
    await clock.advance(1500);
    action.press();
    action.leave();
    expect(calls.settled).not.toHaveBeenCalled();
    undone.resolve();
    await clock.advance(0);
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.left).not.toHaveBeenCalled();
    expect(action.view().phase).toBe("idle");
  });

  it("settles the action when its undo fails after the button went away", async () => {
    const undone = Promise.withResolvers<void>();
    const { clock, calls, action } = setup(
      async () => "loan",
      () => undone.promise,
    );
    action.press();
    await clock.advance(1500);
    action.press();
    action.leave();
    expect(calls.settled).not.toHaveBeenCalled();
    undone.reject(new Error("offline"));
    await clock.advance(0);
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.failedAway).toHaveBeenCalledExactlyOnceWith(
      new Error("offline"),
    );
    expect(calls.left).not.toHaveBeenCalled();
  });
});

describe("a result that cannot be taken back", () => {
  const canUndo = (result: string) => result === "loan";
  const undo = async () => {};

  it("is only said to be done, and settled after that", async () => {
    const run = async () => "somebody else's";
    const { clock, calls, action } = setup(run, undo, undefined, { canUndo });
    action.press();
    await clock.advance(1499);
    expect(action.view().phase).toBe("done");
    expect(calls.settled).not.toHaveBeenCalled();
    await clock.advance(1);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("somebody else's");
  });

  it("hands nothing on when the button goes away", async () => {
    const run = async () => "somebody else's";
    const { clock, calls, action } = setup(run, undo, undefined, { canUndo });
    action.press();
    await clock.advance(0);
    action.leave();
    expect(calls.settled).toHaveBeenCalledOnce();
    expect(calls.left).not.toHaveBeenCalled();
  });

  it("does not keep the others from being taken back", async () => {
    const run = async () => "loan";
    const { clock, action } = setup(run, undo, undefined, { canUndo });
    action.press();
    await clock.advance(1500);
    expect(action.view().phase).toBe("undo");
  });
});

describe("a failure for good", () => {
  const gone = new Error("gone");
  const refuse = () => Promise.reject(gone);
  const isFinal = (error: Error) => error === gone;

  it("ends the offer of an undo and is told elsewhere", async () => {
    const run = vi.fn(async () => "loan");
    const { clock, calls, action } = setup(run, refuse, undefined, { isFinal });
    action.press();
    await clock.advance(1500);
    action.press();
    await clock.advance(0);
    expect(action.view()).toEqual({ phase: "idle", error: null });
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.failedAway).toHaveBeenCalledExactlyOnceWith(gone);
    // The second click of a double click on "Undo".
    await clock.advance(1499);
    action.press();
    await clock.advance(0);
    expect(run).toHaveBeenCalledOnce();
    await clock.advance(1);
    action.press();
    await clock.advance(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("starts the action over", async () => {
    const { clock, calls, action } = setup(refuse, undefined, undefined, {
      isFinal,
    });
    action.press();
    await clock.advance(0);
    expect(action.view()).toEqual({ phase: "idle", error: null });
    expect(calls.settled).not.toHaveBeenCalled();
    expect(calls.failedAway).toHaveBeenCalledExactlyOnceWith(gone);
  });

  it("is no other failure", async () => {
    const run = () => Promise.reject(new Error("offline"));
    const { clock, calls, action } = setup(run, undefined, undefined, {
      isFinal,
    });
    action.press();
    await clock.advance(0);
    expect(action.view().phase).toBe("failed");
    expect(calls.failedAway).not.toHaveBeenCalled();
  });
});

it("tells its listeners about each step and keeps its view in between", async () => {
  const { clock, action } = setup(async () => "loan");
  const seen: string[] = [];
  const unsubscribe = action.subscribe(() => seen.push(action.view().phase));
  action.press();
  expect(action.view()).toBe(action.view());
  await clock.advance(1500);
  expect(seen).toEqual(["pressed", "done", "idle"]);
  unsubscribe();
  action.press();
  expect(seen).toHaveLength(3);
});

describe("a listener that acts at once", () => {
  it("does not get stuck when it presses on undo", async () => {
    const { clock, calls, action } = setup(
      async () => "loan",
      async () => {},
    );
    let presses = 0;
    action.subscribe(() => {
      if (action.view().phase !== "undo") return;
      presses += 1;
      action.press();
    });
    action.press();
    await clock.advance(60_000);
    expect(presses).toBe(1);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
  });

  it.each([
    ["with an undo", async () => {}, 1],
    ["without an undo", undefined, 0],
  ])("settles once when it leaves on done, %s", async (_, undo, offers) => {
    const { clock, calls, action } = setup(async () => "loan", undo);
    action.subscribe(() => {
      if (action.view().phase === "done") action.leave();
    });
    action.press();
    await clock.advance(60_000);
    expect(action.view().phase).toBe("idle");
    expect(calls.settled).toHaveBeenCalledExactlyOnceWith("loan");
    expect(calls.left).toHaveBeenCalledTimes(offers);
  });
});
