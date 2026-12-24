import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { wishSetup } from "./test-setup.ts";

const setting = "/reading/wishlist-link/setting";

async function linksSetup(env: Record<string, string> = {}) {
  const app = await wishSetup(env);
  const ben = await app.addMember("Ben", "ben@example.com");
  const turn = (enabled: boolean, who: typeof ben = app) =>
    who.call(setting, "PUT", { enabled });
  const linksOn = async () =>
    (await (await app.app.request("/api/v1/instance")).json()).capabilities
      .wishlistLinks as boolean;
  return { ...app, ben, turn, linksOn };
}

describe("turning wishlist links off", () => {
  it("is off the table until an admin does it", async () => {
    const { linksOn, ben, turn, visit, token } = await linksSetup();
    expect(await linksOn()).toBe(true);
    expect((await turn(false, ben)).status).toBe(403);
    expect(await linksOn()).toBe(true);
    expect((await visit(token)).status).toBe(200);
  });

  it("answers a link like one that never existed, until on again", async () => {
    const { turn, linksOn, visit, mark, list, wishes, token } =
      await linksSetup();
    const markId = randomUUID();
    await mark(wishes.Emma, markId);
    expect((await turn(false)).status).toBe(204);
    expect(await linksOn()).toBe(false);

    const unknown = await visit("no-such-link");
    for (const answer of [
      await visit(token),
      await visit(`${token}/books/${wishes.Momo}/cover`),
      await mark(wishes.Momo),
      await visit(`${token}/books/${wishes.Emma}/mark`, { method: "DELETE" }),
    ]) {
      expect([answer.status, answer.body]).toEqual([
        unknown.status,
        unknown.body,
      ]);
    }

    expect((await turn(true)).status).toBe(204);
    expect(
      (await list({ marks: [markId] })).items.map((item) => item.mark),
    ).toEqual(["mine", null]);
  });

  it("refuses to make or show a link, but keeps it", async () => {
    const { turn, call, token } = await linksSetup();
    await turn(false);
    for (const method of ["GET", "POST"]) {
      const res = await call("/reading/wishlist-link", method);
      expect([res.status, res.body.error.code]).toEqual([
        403,
        "wishlist_links_off",
      ]);
    }
    await turn(true);
    expect((await call("/reading/wishlist-link")).body).toEqual({ token });
  });

  it("leaves the household's wishlists and marks alone", async () => {
    const { turn, ben, wishes } = await linksSetup();
    await turn(false);
    expect(
      (
        await ben.call(`/reading/wishes/${wishes.Momo}/mark`, "PUT", {
          markId: randomUUID(),
        })
      ).status,
    ).toBe(204);
    const theirs = (await ben.call("/reading/household/wishlists")).body;
    expect(theirs.items[0].wishes).toHaveLength(2);
  });

  it("cannot be done in the demo", async () => {
    const { turn, linksOn } = await linksSetup({ DEMO: "on" });
    const res = await turn(false);
    expect([res.status, res.body.error.code]).toEqual([403, "demo_locked"]);
    expect(await linksOn()).toBe(true);
  });
});
