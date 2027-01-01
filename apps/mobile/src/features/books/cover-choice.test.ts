import { describe, expect, test, vi } from "vitest";
import { callServer, sendFile } from "../server/call.ts";
import { createCoverTrial, restoreCover } from "./cover-choice.ts";

vi.mock("expo-file-system", () => ({
  File: class {
    constructor(readonly uri: string) {}
  },
}));
vi.mock("expo-router", () => ({ router: {} }));
vi.mock("../server/call.ts", () => ({
  callServer: vi.fn(),
  sendFile: vi.fn(),
}));

const first = { key: "current" };
const [a, b, c] = [{ key: "a" }, { key: "b" }, { key: "c" }];

/** A trial whose requests wait until the test settles them. */
function trial() {
  const sent: string[] = [];
  const waiting: { done: () => void; fail: () => void }[] = [];
  const failed: string[] = [];
  const request = (name: string) => {
    sent.push(name);
    return new Promise<void>((done, reject) => {
      waiting.push({ done, fail: () => reject(new Error(name)) });
    });
  };
  const cover = createCoverTrial<{ key: string }>({
    put: (option) => request(option.key),
    restore: () => request("restore"),
    onChange: () => {},
    onError: (_, option) => failed.push(option.key),
  });
  const settle = async (how: "done" | "fail" = "done") => {
    waiting.shift()?.[how]();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { cover, sent, failed, settle };
}

describe("trying covers on the book", () => {
  test("sends the first and the last of presses made while one runs", async () => {
    const { cover, sent, settle } = trial();
    cover.press(a);
    cover.press(b);
    cover.press(c);
    expect(sent).toEqual(["a"]);
    await settle();
    await settle();
    expect(sent).toEqual(["a", "c"]);
    expect(cover.current).toBe("c");
  });

  test("stays at the cover before when a request fails", async () => {
    const { cover, failed, settle } = trial();
    cover.press(a);
    await settle();
    cover.press(b);
    await settle("fail");
    expect(cover.current).toBe("a");
    expect(cover.pressed).toBe("a");
    expect(failed).toEqual(["b"]);
  });

  test("restores the first cover when it is pressed again", async () => {
    const { cover, sent, settle } = trial();
    cover.press(a);
    cover.press(first);
    await settle();
    await settle();
    expect(sent).toEqual(["a", "restore"]);
    expect(cover.current).toBe("current");
  });

  test("sends nothing for the cover the book already has", () => {
    const { cover, sent } = trial();
    cover.press(first);
    expect(sent).toEqual([]);
  });

  test("sends again after a failure, as the server may have taken it", async () => {
    const { cover, sent, settle } = trial();
    cover.press(a);
    await settle("fail");
    cover.press(first);
    expect(sent).toEqual(["a", "restore"]);
  });

  test("sends the first cover again once another device changed the book's", () => {
    const { cover, sent } = trial();
    cover.forget();
    expect(cover.current).toBeUndefined();
    cover.press(first);
    expect(sent).toEqual(["restore"]);
  });
});

test("puts the kept picture back, or removes when there was none", async () => {
  await restoreCover("1", "file:///kept.jpg");
  expect(sendFile).toHaveBeenLastCalledWith(
    expect.anything(),
    { uri: "file:///kept.jpg" },
    "PUT",
  );
  expect(callServer).not.toHaveBeenCalled();

  await restoreCover("1", null);
  expect(callServer).toHaveBeenCalledTimes(1);
  expect(sendFile).toHaveBeenCalledTimes(1);
});
