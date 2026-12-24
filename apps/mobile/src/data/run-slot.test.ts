import { describe, expect, it } from "vitest";
import { createRunSlots, isTransient } from "./run-slot.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

describe("isTransient", () => {
  it("holds back for statuses that may pass", () => {
    for (const status of [401, 408, 429, 500, 503]) {
      expect(isTransient(status)).toBe(true);
    }
    for (const status of [200, 400, 403, 404, 409, 422]) {
      expect(isTransient(status)).toBe(false);
    }
  });
});

describe("createRunSlots", () => {
  function setup() {
    const owner = {};
    const runs: {
      target: string;
      done: ReturnType<typeof deferred<string>>;
    }[] = [];
    let wipes = 0;
    const { request } = createRunSlots<object, string, string>({
      run: (_, target) => {
        const done = deferred<string>();
        runs.push({ target, done });
        return done.promise;
      },
      wipes: () => wipes,
      stopped: "stopped",
    });
    return { owner, runs, request, wipe: () => wipes++ };
  }

  it("starts a run at once when none is in progress", async () => {
    const { owner, runs, request } = setup();
    const first = request(owner, "a");
    expect(runs).toHaveLength(1);
    runs[0]?.done.resolve("one");
    expect(await first).toBe("one");
    const second = request(owner, "b");
    expect(runs).toHaveLength(2);
    runs[1]?.done.resolve("two");
    expect(await second).toBe("two");
  });

  it("shares one further run between calls during a run, with the latest target", async () => {
    const { owner, runs, request } = setup();
    const first = request(owner, "a");
    const second = request(owner, "b");
    const third = request(owner, "c");
    expect(second).toBe(third);
    expect(runs).toHaveLength(1);
    runs[0]?.done.resolve("one");
    expect(await first).toBe("one");
    await Promise.resolve();
    await Promise.resolve();
    expect(runs).toHaveLength(2);
    expect(runs[1]?.target).toBe("c");
    runs[1]?.done.resolve("two");
    expect(await second).toBe("two");
  });

  it("starts the further run even when the current one failed", async () => {
    const { owner, runs, request } = setup();
    const first = request(owner, "a");
    const second = request(owner, "b");
    runs[0]?.done.reject(new Error("boom"));
    await expect(first).rejects.toThrow("boom");
    await Promise.resolve();
    await Promise.resolve();
    expect(runs).toHaveLength(2);
    runs[1]?.done.resolve("two");
    expect(await second).toBe("two");
  });

  it("answers stopped without a run when a wipe came in between", async () => {
    const { owner, runs, request, wipe } = setup();
    const first = request(owner, "a");
    const second = request(owner, "b");
    wipe();
    runs[0]?.done.resolve("one");
    await first;
    expect(await second).toBe("stopped");
    expect(runs).toHaveLength(1);
  });
});
