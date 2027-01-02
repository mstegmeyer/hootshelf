import { describe, expect, it } from "vitest";
import { withAddId } from "./add-id.ts";

let made = 0;
const makeId = () => `id-${++made}`;
const idFor = (choices: unknown) =>
  withAddId(choices, makeId, async (id) => id);
const failedId = async (choices: unknown) => {
  let sent = "";
  await withAddId(choices, makeId, async (id) => {
    sent = id;
    throw new Error("lost");
  }).catch(() => {});
  return sent;
};

describe("withAddId", () => {
  it("keeps the id for the same choices until the add succeeds", async () => {
    const first = await failedId({ bookId: "a" });
    expect(await idFor({ bookId: "a" })).toBe(first);
    expect(await idFor({ bookId: "a" })).not.toBe(first);
  });

  it("gives other choices another id", async () => {
    const first = await failedId({ bookId: "b" });
    expect(await idFor({ bookId: "b", note: "signed" })).not.toBe(first);
  });
});
