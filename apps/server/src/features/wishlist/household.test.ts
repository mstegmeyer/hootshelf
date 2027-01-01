import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { removeUser } from "../users/service.ts";
import { type Household, wishSetup } from "./test-setup.ts";

async function household(env?: Record<string, string>) {
  const app = await wishSetup(env);
  const ben = await app.addMember("Ben", "ben@example.com");
  const cleo = await app.addMember("Cleo", "cleo@example.com");
  const listsFor = async (member: typeof ben) =>
    (await member.call("/reading/household/wishlists")).body as Household;
  return { ...app, ben, cleo, listsFor };
}

describe("the household's wishlists", () => {
  it("lists the others', and leaves out one's own and empty ones", async () => {
    const { ben, listsFor, wishes, momo } = await household();
    const lists = await listsFor(ben);
    expect(lists.items).toEqual([
      {
        user: { id: expect.any(String), name: "Admin" },
        wishes: [
          {
            id: wishes.Emma,
            book: {
              id: expect.any(String),
              title: "Emma",
              authors: ["Michael Ende"],
              thumbnailUrl: null,
            },
            isbn: null,
            mark: null,
          },
          {
            id: wishes.Momo,
            book: {
              id: momo,
              title: "Momo",
              authors: ["Michael Ende"],
              thumbnailUrl: null,
            },
            isbn: "9783522202107",
            mark: null,
          },
        ],
      },
    ]);
  });

  it("leaves out what a buy link needs with BUY_LINK=off", async () => {
    const { ben, listsFor } = await household({ BUY_LINK: "off" });
    const lists = await listsFor(ben);
    expect(lists.items[0]?.wishes).toEqual([
      expect.objectContaining({ isbn: null }),
      expect.objectContaining({ isbn: null }),
    ]);
  });

  it("shares its marks with the public list", async () => {
    const { ben, cleo, listsFor, wishes, mark, list } = await household();
    const marked = await ben.call(
      `/reading/wishes/${wishes.Momo}/mark`,
      "PUT",
      {
        markId: randomUUID(),
      },
    );
    expect(marked.status).toBe(204);
    await mark(wishes.Emma);
    const states = async (member: typeof ben) =>
      (await listsFor(member)).items[0]?.wishes.map((wish) => wish.mark);
    expect(await states(ben)).toEqual(["taken", "mine"]);
    expect(await states(cleo)).toEqual(["taken", "taken"]);
    expect((await list()).items.map((item) => item.mark)).toEqual([
      "taken",
      "taken",
    ]);
    const undo = (member: typeof ben) =>
      member.call(`/reading/wishes/${wishes.Momo}/mark?undo=true`, "DELETE");
    expect((await undo(cleo)).status).toBe(409);
    expect((await undo(ben)).status).toBe(204);
  });

  it("frees anybody's mark", async () => {
    const { ben, cleo, wishes, mark, list } = await household();
    await mark(wishes.Momo);
    await cleo.call(`/reading/wishes/${wishes.Momo}/mark`, "DELETE");
    expect((await list()).items[1]?.mark).toBeNull();
    expect(
      (await ben.call(`/reading/wishes/nothing/mark`, "DELETE")).status,
    ).toBe(404);
  });

  it("keeps the mark of a member who is removed, without their name", async () => {
    const { ben, wishes, list, db, paths, clock } = await household();
    await ben.call(`/reading/wishes/${wishes.Momo}/mark`, "PUT", {
      markId: randomUUID(),
    });
    const ids = db.$client.prepare("select id, email from user").all() as {
      id: string;
      email: string;
    }[];
    const id = (email: string) =>
      ids.find((user) => user.email === email)?.id ?? "";
    await removeUser(
      db,
      paths,
      clock,
      id("admin@example.com"),
      id("ben@example.com"),
      false,
    );
    expect(db.$client.prepare("select member_id from wish_mark").all()).toEqual(
      [{ member_id: null }],
    );
    expect((await list()).items[1]?.mark).toBe("taken");
  });
});
