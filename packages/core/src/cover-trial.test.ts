import { describe, expect, test } from "vitest";
import { createCoverTrial } from "./cover-trial.ts";

class Lost extends Error {}

const first = { key: "current" };
const [a, b, c] = [{ key: "a" }, { key: "b" }, { key: "c" }];

/** A trial whose requests wait until the test settles them. */
function trial() {
  const sent: string[] = [];
  const waiting: { done: () => void; fail: (error: Error) => void }[] = [];
  const failed: string[] = [];
  const request = (name: string) => {
    sent.push(name);
    return new Promise<void>((done, reject) => {
      waiting.push({ done, fail: reject });
    });
  };
  const cover = createCoverTrial<{ key: string }>({
    put: (option) => request(option.key),
    restore: () => request("restore"),
    isUnanswered: (error) => error instanceof Lost,
    onChange: () => {},
    onError: (_, option) => failed.push(option.key),
  });
  const settle = async (how: "done" | "lost" | "refused" = "done") => {
    const next = waiting.shift();
    if (how === "done") next?.done();
    else next?.fail(how === "lost" ? new Lost() : new Error(how));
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
    await settle("refused");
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

  test("sends again after no answer came, as the server may have taken it", async () => {
    const { cover, sent, settle } = trial();
    cover.press(a);
    await settle("lost");
    cover.press(first);
    expect(sent).toEqual(["a", "restore"]);
  });

  test("sends nothing after a refusal, which changed nothing", async () => {
    const { cover, sent, settle } = trial();
    cover.press(a);
    await settle("refused");
    cover.press(first);
    expect(sent).toEqual(["a"]);
  });

  test("sends the first cover again once another device changed the book's", () => {
    const { cover, sent } = trial();
    cover.forget();
    expect(cover.current).toBeUndefined();
    cover.press(first);
    expect(sent).toEqual(["restore"]);
  });
});
