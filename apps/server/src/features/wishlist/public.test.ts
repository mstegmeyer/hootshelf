import { randomUUID } from "node:crypto";
import { coverColorCount, coverColorIndex } from "@hootshelf/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { saveCover } from "../books/covers.ts";
import { wishlistLimits } from "./public-routes.ts";
import { wishSetup } from "./test-setup.ts";

const png = () =>
  sharp({
    create: { width: 40, height: 60, channels: 3, background: "#123456" },
  })
    .png()
    .toBuffer();

describe("a shared wishlist", () => {
  it("answers 404 for a wrong, an old and a switched-off link", async () => {
    const { call, visit, token } = await wishSetup();
    expect((await visit("wrong")).status).toBe(404);
    const next = (await call("/reading/wishlist-link", "POST")).body.token;
    expect(next).not.toBe(token);
    expect((await visit(token)).status).toBe(404);
    expect((await visit(next)).status).toBe(200);
    expect((await call("/reading/wishlist-link")).body).toEqual({
      token: next,
    });
    await call("/reading/wishlist-link", "DELETE");
    expect((await visit(next)).status).toBe(404);
    expect((await call("/reading/wishlist-link")).body).toEqual({
      token: null,
    });
  });

  it("shows the wishlist, newest first, and nothing else", async () => {
    const app = await wishSetup();
    await app.addBook({ title: "Owned", authors: [], copy: {} });
    const borrowedWish = await app.addBook({
      title: "Borrowed",
      authors: [],
      wantToRead: true,
    });
    app.borrow(borrowedWish);
    expect(await app.list()).toEqual({
      name: "Admin",
      own: false,
      buyLink: true,
      items: [
        {
          id: app.wishes.Emma,
          title: "Emma",
          authors: ["Michael Ende"],
          coverUrl: null,
          coverColorIndex: expect.any(Number),
          isbn: null,
          mark: null,
        },
        {
          id: app.wishes.Momo,
          title: "Momo",
          authors: ["Michael Ende"],
          coverUrl: null,
          coverColorIndex: expect.any(Number),
          isbn: "9783522202107",
          mark: null,
        },
      ],
    });
  });

  it("gives a book the cloth colour it has in the library, not its id", async () => {
    const app = await wishSetup();
    const id = await app.addBook({
      title: "Ulysses",
      authors: [],
      wantToRead: true,
    });
    const item = (await app.list()).items.find(
      (wish) => wish.title === "Ulysses",
    );
    expect(item?.coverColorIndex).toBe(coverColorIndex(id, coverColorCount));
    expect(JSON.stringify(item)).not.toContain(id);
  });

  it("leaves out what a buy link needs with BUY_LINK=off", async () => {
    const { list } = await wishSetup({ BUY_LINK: "off" });
    const shown = await list();
    expect(shown.buyLink).toBe(false);
    expect(shown.items.map((item) => item.isbn)).toEqual([null, null]);
  });

  it("says that the signed-in wisher is looking at their own list", async () => {
    const { list, adminToken } = await wishSetup();
    expect((await list({ as: adminToken })).own).toBe(true);
  });

  it("takes a book once", async () => {
    const { mark, list, wishes } = await wishSetup();
    const mine = randomUUID();
    expect((await mark(wishes.Momo, mine)).status).toBe(204);
    expect((await mark(wishes.Momo, mine)).status).toBe(204);
    const other = await mark(wishes.Momo);
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe("already_taken");
    const states = async (marks: string[] = []) =>
      (await list({ marks })).items.map((item) => item.mark);
    expect(await states()).toEqual([null, "taken"]);
    expect(await states([mine])).toEqual([null, "mine"]);
  });

  it("frees a book for anybody, and undoes only one's own mark", async () => {
    const { mark, visit, token, wishes } = await wishSetup();
    const path = `${token}/books/${wishes.Momo}/mark`;
    const first = randomUUID();
    await mark(wishes.Momo, first);
    expect((await visit(path, { method: "DELETE" })).status).toBe(204);
    expect((await visit(path, { method: "DELETE" })).status).toBe(204);
    await mark(wishes.Momo);
    const late = await visit(`${path}?undo=true`, {
      method: "DELETE",
      marks: [first],
    });
    expect(late.status).toBe(409);
    const second = randomUUID();
    await visit(path, { method: "DELETE" });
    await mark(wishes.Momo, second);
    const undone = await visit(`${path}?undo=true`, {
      method: "DELETE",
      marks: [second],
    });
    expect(undone.status).toBe(204);
  });

  it("knows a signed-in member's mark without their browser's help", async () => {
    const app = await wishSetup();
    const ben = await app.addMember("Ben", "ben@example.com");
    const cleo = await app.addMember("Cleo", "cleo@example.com");
    await app.mark(app.wishes.Momo, randomUUID(), { as: ben.token });
    const seenBy = async (as?: string) =>
      (await app.list({ as })).items[1]?.mark;
    expect(await seenBy(ben.token)).toBe("mine");
    expect(await seenBy(cleo.token)).toBe("taken");
    expect(await seenBy()).toBe("taken");
  });

  it("keeps a mark while the book is off the list, and drops it with the wish", async () => {
    const app = await wishSetup();
    await app.mark(app.wishes.Momo);
    app.borrow(app.momo);
    expect((await app.list()).items.map((item) => item.title)).toEqual([
      "Emma",
    ]);
    expect((await app.mark(app.wishes.Momo)).status).toBe(404);
    app.db.$client.prepare("delete from loan").run();
    expect((await app.list()).items[1]?.mark).toBe("taken");
    await app.clear(app.momo);
    expect(app.db.$client.prepare("select * from wish_mark").all()).toEqual([]);
  });

  it("serves the covers of its list and no other", async () => {
    const app = await wishSetup();
    const owned = await app.addBook({ title: "Owned", authors: [], copy: {} });
    await saveCover(app.db, app.paths, app.momo, await png());
    await saveCover(app.db, app.paths, owned, await png());
    const url = (await app.list()).items[1]?.coverUrl ?? "";
    const cover = await app.request(url);
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toBe("image/jpeg");
    const ownedRead = (await app.call(`/reading/books/${owned}`, "PUT", {
      status: "want",
      date: "2026-12-01",
    })) as { status: number };
    expect(ownedRead.status).toBe(200);
    const { id } = (await app.call(`/reading/books/${owned}`)).body.current;
    const other = await app.visit(`${app.token}/books/${id}/cover`);
    expect(other.status).toBe(404);
  });

  it("holds up an address that guesses links, not one that has one", async () => {
    const { visit, token, clock } = await wishSetup();
    for (let i = 0; i < wishlistLimits.unknownLinks; i++) {
      expect((await visit(`wrong${i}`)).status).toBe(404);
    }
    const blocked = await visit("wrong");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("60");
    expect((await visit(token)).status).toBe(200);
    expect((await visit("wrong", { address: "10.0.0.9" })).status).toBe(404);
    clock.advance(wishlistLimits.windowMs);
    expect((await visit("wrong")).status).toBe(404);
  });

  it("limits how often an address marks", async () => {
    const { visit, token, wishes, mark } = await wishSetup();
    const path = `${token}/books/${wishes.Momo}/mark`;
    for (let i = 0; i < wishlistLimits.writes; i++) {
      expect((await visit(path, { method: "DELETE" })).status).toBe(204);
    }
    expect((await mark(wishes.Momo)).status).toBe(429);
    expect((await visit(token)).status).toBe(200);
  });

  it("tells search engines and the shop nothing about itself", async () => {
    const { visit, token } = await wishSetup();
    for (const { headers } of [await visit(token), await visit("wrong")]) {
      expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(headers.get("referrer-policy")).toBe("no-referrer");
      expect(headers.get("cache-control")).toBe("no-store");
    }
  });
});
