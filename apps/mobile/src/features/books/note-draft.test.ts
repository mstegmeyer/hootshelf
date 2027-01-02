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
