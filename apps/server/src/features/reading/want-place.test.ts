import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { reading } from "../../db/schema.ts";
import { testClock } from "../../test/clock.ts";
import type { PublicList } from "../wishlist/test-setup.ts";
import { setup } from "./test-setup.ts";

type Person = Pick<Awaited<ReturnType<typeof setup>>, "call" | "setStatus">;
type Want = {
  items: { book: { title: string } }[];
  nextCursor: string | null;
  total: number;
};

/** Ada, Emma and Momo, wanted in this order one second apart and not owned. */
async function wanting() {
  const clock = testClock(Date.parse("2026-12-31T12:00:00Z"));
  const app = await setup(clock);
  const want = async (title: string, by: Person = app) => {
    const id = await app.addBook({ title });
    clock.advance(1000);
    await by.setStatus(id, "want");
    return id;
  };
  const ada = await want("Ada");
  const emma = await want("Emma");
  const momo = await want("Momo");
  clock.advance(1000);
  const place = (bookId: string, beside: unknown, by: Person = app) =>
    by.call(`/reading/books/${bookId}/want-place`, "PUT", beside);
  const titles = async (
    reach: "within" | "wishlist" = "wishlist",
    by: Person = app,
  ) =>
    ((await by.call(`/reading/want?reach=${reach}`)).body as Want).items.map(
      (item) => item.book.title,
    );
  /** The whole wishlist, one book a page. */
  const pages = async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : "";
      const page: Want = (
        await app.call(`/reading/want?reach=wishlist&limit=1${query}`)
      ).body;
      seen.push(...page.items.map((item) => item.book.title));
      expect(seen.length).toBeLessThanOrEqual(page.total);
      cursor = page.nextCursor;
    } while (cursor);
    return seen;
  };
  const orders = () =>
    app.db
      .select({ id: reading.id, wantOrder: reading.wantOrder })
      .from(reading)
      .orderBy(reading.id)
      .all();
  return {
    ...app,
    clock,
    want,
    place,
    titles,
    pages,
    orders,
    ada,
    emma,
    momo,
  };
}

describe("the place of a wanted book", () => {
  it("puts a book before another, below one wanted afterwards", async () => {
    const { want, place, titles, state, ada, momo } = await wanting();
    expect(await titles()).toEqual(["Momo", "Emma", "Ada"]);

    const res = await place(ada, { before: momo });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(await state(ada));
    expect(JSON.stringify(res.body)).not.toContain("wantOrder");
    expect(await titles()).toEqual(["Ada", "Momo", "Emma"]);
    await want("Dune");
    expect(await titles()).toEqual(["Dune", "Ada", "Momo", "Emma"]);
  });

  it("puts a book after another, and does nothing when asked again", async () => {
    const { place, titles, orders, emma, momo } = await wanting();
    await place(momo, { after: emma });
    expect(await titles()).toEqual(["Emma", "Momo", "Ada"]);
    const after = orders();

    expect((await place(momo, { after: emma })).status).toBe(200);
    expect(orders()).toEqual(after);
  });

  it("gives every book once, page by page", async () => {
    const { db, want, place, pages, ada, emma } = await wanting();
    // Wanted in the same moment, as an import does it.
    const twins = [await want("Twin 1"), await want("Twin 2")];
    for (const id of twins) {
      db.update(reading)
        .set({ createdAt: Date.parse("2026-12-31T12:00:02Z") })
        .where(eq(reading.bookId, id))
        .run();
    }
    await place(ada, { before: emma });

    const seen = await pages();
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(seen[0]).toBe("Momo");
    expect(seen.indexOf("Ada")).toBe(seen.indexOf("Emma") - 1);
  });

  it("pages through books that stand between two milliseconds", async () => {
    const { db, want, place, pages, orders, ada, emma, momo } = await wanting();
    const dune = await want("Dune");
    db.update(reading)
      .set({ createdAt: Date.parse("2026-12-31T12:00:02.999Z") })
      .where(eq(reading.bookId, emma))
      .run();
    await place(ada, { after: momo });
    await place(dune, { after: momo });

    const fractions = orders().flatMap(({ wantOrder }) =>
      wantOrder === null ? [] : wantOrder % 1,
    );
    expect(fractions.sort()).toEqual([0.5, 0.75]);
    expect(await pages()).toEqual(["Momo", "Dune", "Ada", "Emma"]);
  });

  it("is one order for what is within reach and what is not", async () => {
    const { call, place, titles, ada, emma, momo } = await wanting();
    await place(ada, { before: momo });
    await call(`/books/${momo}/copies`, "POST", {});
    await call(`/books/${ada}/copies`, "POST", {});

    expect(await titles("within")).toEqual(["Ada", "Momo"]);
    expect(await titles("wishlist")).toEqual(["Emma"]);

    await place(emma, { after: ada });
    await call(`/books/${emma}/copies`, "POST", {});
    expect(await titles("within")).toEqual(["Ada", "Emma", "Momo"]);
  });

  it("keeps the place of a book taken up and put back", async () => {
    const { place, titles, setStatus, ada, momo } = await wanting();
    await place(ada, { before: momo });
    await setStatus(ada, "reading", "2026-12-31");
    expect(await titles()).toEqual(["Momo", "Emma"]);
    await setStatus(ada, "want");
    expect(await titles()).toEqual(["Ada", "Momo", "Emma"]);
  });

  it("puts a book that is wanted again after it was read on top", async () => {
    const { clock, finish, setStatus, place, titles, ada, emma } =
      await wanting();
    await place(ada, { after: emma });
    await place(emma, { after: ada });
    await finish(emma, "2026-12-30");
    clock.advance(1000);
    await setStatus(emma, "want");
    expect(await titles()).toEqual(["Emma", "Momo", "Ada"]);
  });

  it("refuses a neighbour that is not wanted any more, and moves nothing", async () => {
    const { finish, place, titles, orders, addBook, ada, momo, emma } =
      await wanting();
    await place(emma, { before: momo });
    await finish(momo, "2026-12-30");
    const before = orders();

    for (const beside of [
      { before: momo },
      { after: momo },
      { before: await addBook({ title: "Never wanted" }) },
      { before: "unknown" },
    ]) {
      const res = await place(ada, beside);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("not_wanted");
    }
    const finished = await place(momo, { before: ada });
    expect(finished.status).toBe(409);
    expect(finished.body.error.code).toBe("not_wanted");
    expect(orders()).toEqual(before);
    expect(await titles()).toEqual(["Emma", "Ada"]);
  });

  it("answers 404 for an unknown book and 400 unless exactly one neighbour is named", async () => {
    const { place, ada, momo } = await wanting();
    const unknown = await place("unknown", { before: ada });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("not_found");
    for (const body of [{}, { before: ada, after: momo }, { before: 1 }]) {
      const res = await place(ada, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
  });

  it("orders only one's own list", async () => {
    const { clock, addMember, want, place, titles, orders, ada, emma, momo } =
      await wanting();
    const ben = await addMember("Ben", "ben@example.com");
    for (const id of [momo, ada]) {
      clock.advance(1000);
      await ben.setStatus(id, "want");
    }
    const dune = await want("Dune", ben);

    const before = orders();
    expect((await place(emma, { before: momo }, ben)).status).toBe(409);
    expect((await place(ada, { after: emma }, ben)).status).toBe(409);
    expect(orders()).toEqual(before);

    await place(dune, { after: momo }, ben);
    expect(await titles("wishlist", ben)).toEqual(["Ada", "Momo", "Dune"]);
    expect(await titles()).toEqual(["Momo", "Emma", "Ada"]);
  });

  it("orders the wishes others see, without saying more than the order", async () => {
    const { addMember, call, place, request, ada, momo } = await wanting();
    const ben = await addMember("Ben", "ben@example.com");
    await place(ada, { before: momo });
    const expected = ["Ada", "Momo", "Emma"];

    const household = await ben.call("/reading/household/wishlists");
    expect(household.body.items).toMatchObject([
      { wishes: expected.map((title) => ({ book: { title } })) },
    ]);
    expect(JSON.stringify(household.body)).not.toContain("wantOrder");

    const { token } = (await call("/reading/wishlist-link", "POST")).body;
    const shared = await request(`/api/v1/wishlist/${token}`);
    const body = (await shared.json()) as PublicList;
    expect(body.items.map((wish) => wish.title)).toEqual(expected);
    expect(JSON.stringify(body)).not.toContain("wantOrder");
  });
});
