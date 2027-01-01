import { describe, expect, it, vi } from "vitest";
import { createNoteSaver } from "./note-draft.ts";

describe("createNoteSaver", () => {
  it("does not send what has not changed", async () => {
    const send = vi.fn(async () => {});
    expect(await createNoteSaver(send)(" signed ", "signed")).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
  it("sends one text once while it is under way", async () => {
    const send = vi.fn(async () => {});
    const save = createNoteSaver(send);
    await Promise.all([save("signed", null), save("signed", null)]);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("keeps what was not saved, and sends it again", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error())
      .mockResolvedValue(0);
    const save = createNoteSaver(send);
    expect(await save("signed", null)).toBe(false);
    expect(await save("signed", null)).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("two saves of one note", () => {
  const deferred = () => {
    const done: (() => void)[] = [];
    const send = vi.fn(
      (_note: string) => new Promise<void>((resolve) => done.push(resolve)),
    );
    return { send, done, save: createNoteSaver(send) };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it("write one after the other", async () => {
    const { send, done, save } = deferred();
    const first = save("b", "a");
    const second = save("c", "a");
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    done[0]?.();
    await settle();
    expect(send.mock.calls.at(-1)?.[0]).toBe("c");
    done[1]?.();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
  });

  it("compare the second with what the first wrote", async () => {
    const { send, done, save } = deferred();
    save("b", "a");
    const back = save("a", "a");
    done[0]?.();
    await settle();
    expect(send.mock.calls.map(([note]) => note)).toEqual(["b", "a"]);
    done[1]?.();
    expect(await back).toBe(true);
  });
});
