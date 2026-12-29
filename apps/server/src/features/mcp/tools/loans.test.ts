import { createMcpHandler } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { loadCatalogues } from "../../../config.ts";
import { createTestApp } from "../../../test/app.ts";
import { connectMcp } from "../../../test/mcp.ts";
import { apiFor } from "../api.ts";
import { createMcpServer } from "../server.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const send = async (path: string, body?: unknown, method = "POST") => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    expect(res.ok).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: each route answers its own shape
    return (res.status === 204 ? null : await res.json()) as any;
  };
  const get = (path: string) => send(path, undefined, "GET");
  const { secret } = await send("/account/api-keys", {
    name: "Agent",
    access: "write",
  });
  const { call } = await connectMcp(app.app, secret);
  const add = async (input: object = { copy: {} }) => {
    const book = await send("/books", { title: "Emma", ...input });
    return {
      id: book.id as string,
      copyIds: book.copies.map((copy: { id: string }) => copy.id) as string[],
    };
  };
  const addCopy = async (bookId: string, copy: object) =>
    (await send(`/books/${bookId}/copies`, copy)).copies.at(-1).id as string;
  const borrow = (bookId: string, rest: object = {}) =>
    send("/loans/borrowed", {
      bookId,
      contact: { name: "Sophie" },
      startedOn: "2026-01-05",
      ...rest,
    });
  const lend = (bookId: string, rest: object = {}) =>
    call("lend_book", {
      bookId,
      person: "Anna",
      day: "2026-02-01",
      newPerson: true,
      ...rest,
    });
  const giveBack = (bookId: string, rest: object = {}) =>
    call("return_book", {
      bookId,
      day: "2026-03-01",
      direction: "lent",
      ...rest,
    });
  const people = async () =>
    (await get("/contacts")).items.map((c: { name: string }) => c.name);
  const open = async (list: "lent" | "borrowed" = "lent") =>
    (await get(`/loans/${list}`)).items;
  return {
    app: app.app,
    secret,
    call,
    send,
    get,
    add,
    addCopy,
    borrow,
    lend,
    giveBack,
    people,
    open,
  };
}

describe("lend_book", () => {
  it("lends the free copy to a new person", async () => {
    const { add, send, lend, open } = await setup();
    const shelf = await send("/locations", { name: "Shelf A" });
    const { id, copyIds } = await add({
      copy: { locationId: shelf.id, format: "paperback" },
    });
    const { data } = await lend(id, {
      dueOn: "2026-02-20",
      note: " Signed ",
    });
    const [loan] = await open();
    expect(data).toEqual({
      done: true,
      loan: {
        id: loan.id,
        direction: "lent",
        book: { id, title: "Emma", authors: [] },
        person: "Anna",
        since: "2026-02-01",
        dueOn: "2026-02-20",
        note: "Signed",
        copy: { id: copyIds[0], format: "paperback", place: "Shelf A" },
      },
      notes: [],
    });
  });

  it('finds "anna" as Anna and adds nobody', async () => {
    const { add, send, lend, people } = await setup();
    await send("/contacts", { name: "Anna" });
    const { id } = await add();
    const { data } = await lend(id, { person: " anna ", newPerson: undefined });
    expect(data.loan.person).toBe("Anna");
    expect(data.notes).toEqual([]);
    expect(await people()).toEqual(["Anna"]);
  });

  it("says that a person to be added is known already", async () => {
    const { add, send, lend, people } = await setup();
    await send("/contacts", { name: "Anna" });
    const { id } = await add();
    const { data } = await lend(id, { person: "anna" });
    expect(data.notes).toEqual(['"Anna" was known already; nobody was added.']);
    expect(await people()).toEqual(["Anna"]);
  });

  it("asks before adding a person, naming everyone known", async () => {
    const { add, send, lend, people, open } = await setup();
    const known = ["Anna"];
    for (let i = 10; i < 30; i++) known.push(`Person ${i}`);
    for (const name of known) await send("/contacts", { name });
    const { id } = await add();
    const { data } = await lend(id, { person: "Ana", newPerson: undefined });
    expect(data).toMatchObject({
      done: false,
      reason: "unknown_person",
      knownPeople: known,
    });
    expect(data.message).toContain("newPerson: true");
    expect(await people()).toEqual(known);
    expect(await open()).toEqual([]);
  });

  it("lends once when called twice", async () => {
    const { add, lend, open, people } = await setup();
    const { id } = await add();
    await lend(id);
    const { isError, data } = await lend(id);
    expect(isError).toBe(true);
    expect(data.error).toMatchObject({
      code: "no_free_copy",
      lent: [{ person: "Anna", since: "2026-02-01" }],
    });
    expect(data.error.message).toContain('"Anna" since 2026-02-01');
    expect(await open()).toHaveLength(1);
    expect(await people()).toEqual(["Anna"]);
  });

  it("refuses a book without a printed copy, borrowed or not", async () => {
    const { add, borrow, lend, people } = await setup();
    const wanted = await add({ wantToRead: true });
    const none = (await lend(wanted.id)).data.error;
    expect(none.code).toBe("no_free_copy");
    expect(none.message).toContain("no printed copy");
    await borrow(wanted.id);
    const borrowed = (await lend(wanted.id)).data.error;
    expect(borrowed.message).toContain('borrowed from "Sophie"');
    expect(await people()).toEqual(["Sophie"]);
  });

  it("asks which of several free copies to lend", async () => {
    const { add, addCopy, send, lend, open } = await setup();
    const shelf = await send("/locations", { name: "Shelf A" });
    const { id, copyIds } = await add({ copy: { locationId: shelf.id } });
    const second = await addCopy(id, { format: "hardcover", note: "Signed" });
    const { data } = await lend(id);
    expect(data).toMatchObject({ done: false, reason: "which_copy" });
    expect(data.copies).toEqual([
      { id: copyIds[0], place: "Shelf A" },
      { id: second, format: "hardcover", note: "Signed" },
    ]);
    expect(await open()).toEqual([]);

    expect((await lend(id, { copyId: second })).data.loan.copy.id).toBe(second);
    const again = (await lend(id, { copyId: second })).data.error;
    expect(again).toMatchObject({
      code: "copy_lent",
      lent: [{ copyId: second, person: "Anna", since: "2026-02-01" }],
      copies: [{ id: copyIds[0], place: "Shelf A" }],
    });
    expect(again.message).toContain('"Anna" since 2026-02-01');
    expect(again.message).toContain("nothing is to be done");
    expect(await open()).toHaveLength(1);
  });

  it("refuses a copy of another book and lists this book's copies", async () => {
    const { add, lend, open } = await setup();
    const emma = await add();
    const momo = await add({ title: "Momo", copy: {} });
    const { data } = await lend(emma.id, { copyId: momo.copyIds[0] });
    expect(data.error).toMatchObject({
      code: "unknown_copy",
      copies: [{ id: emma.copyIds[0] }],
    });
    expect(await open()).toEqual([]);
  });

  it("adds nobody when the API refuses the loan", async () => {
    const { add, lend, people } = await setup();
    const { id } = await add();
    const { data } = await lend(id, { dueOn: "2026-01-01" });
    expect(data.error.code).toBe("due_before_start");
    expect(await people()).toEqual([]);
  });
});

describe("return_book", () => {
  it("takes back a lent book, once when called twice", async () => {
    const { add, lend, giveBack, open } = await setup();
    const { id } = await add();
    await lend(id);
    const { data } = await giveBack(id);
    expect(data).toMatchObject({
      done: true,
      loan: { person: "Anna", returnedOn: "2026-03-01" },
      notes: [],
    });
    expect(await open()).toEqual([]);

    const again = await giveBack(id);
    expect(again.isError).toBe(true);
    expect(again.data.error).toMatchObject({
      code: "not_on_loan",
      lastLoan: {
        direction: "lent",
        person: "Anna",
        since: "2026-02-01",
        returnedOn: "2026-03-01",
      },
    });
    expect(again.data.error.message).toContain("2026-03-01");
  });

  it("returns a borrowed book", async () => {
    const { add, borrow, giveBack, open } = await setup();
    const { id } = await add({ wantToRead: true });
    await borrow(id);
    const { data } = await giveBack(id, {
      direction: "borrowed",
      person: " sophie",
    });
    expect(data.loan).toMatchObject({
      direction: "borrowed",
      person: "Sophie",
      returnedOn: "2026-03-01",
    });
    expect(await open("borrowed")).toEqual([]);
  });

  it("refuses a book that was never lent, and an unknown one", async () => {
    const { add, giveBack } = await setup();
    const { id } = await add();
    const { data } = await giveBack(id);
    expect(data.error.code).toBe("not_on_loan");
    expect(data.error.lastLoan).toBeUndefined();
    for (const rest of [{}, { loanId: crypto.randomUUID() }]) {
      const unknown = await giveBack(crypto.randomUUID(), rest);
      expect(unknown.data.error.code).toBe("not_found");
    }
  });

  it("ends only a loan with the direction and person named", async () => {
    const { add, borrow, lend, giveBack, open } = await setup();
    const { id } = await add();
    await lend(id, { person: "Ben" });
    const [lent] = await open();
    const loans = [
      {
        id: lent.id,
        direction: "lent",
        person: "Ben",
        since: "2026-02-01",
      },
    ];
    for (const wrong of [
      { person: "Sophie" },
      { direction: "borrowed" },
      { person: "Sophie", loanId: lent.id },
      { direction: "borrowed", loanId: lent.id },
    ]) {
      const { data } = await giveBack(id, wrong);
      expect(data, JSON.stringify(wrong)).toMatchObject({
        done: false,
        reason: "no_loan_fits",
        loans,
      });
      expect(data).not.toHaveProperty("lastLoan");
    }
    expect(await open()).toHaveLength(1);

    await borrow(id);
    const { data } = await giveBack(id, { person: "ben" });
    expect(data.loan).toMatchObject({ person: "Ben", direction: "lent" });
    expect(await open()).toEqual([]);
    expect(await open("borrowed")).toHaveLength(1);
  });

  it("needs a direction", async () => {
    const { add, lend, giveBack, open } = await setup();
    const { id } = await add();
    await lend(id);
    const { data } = await giveBack(id, { direction: undefined });
    expect(data.error.code).toBe("validation_failed");
    expect(await open()).toHaveLength(1);
  });

  it("names the loan returned already when called twice while another is open", async () => {
    const { add, borrow, lend, giveBack, open } = await setup();
    const { id } = await add();
    await lend(id);
    await borrow(id);
    await giveBack(id, { person: "Anna" });
    const { data } = await giveBack(id, { person: "Anna" });
    expect(data).toMatchObject({
      done: false,
      reason: "no_loan_fits",
      loans: [{ direction: "borrowed", person: "Sophie" }],
      lastLoan: { person: "Anna", returnedOn: "2026-03-01" },
    });
    expect(data.message).toContain("nothing is to be done");
    expect(await open("borrowed")).toHaveLength(1);
  });

  it("says that the day was not saved when the app returns it at the same moment", async () => {
    const { app, secret, add, lend, send } = await setup();
    const { id } = await add();
    await lend(id);
    const api = apiFor(async (path, init) => {
      const url = String(path);
      if (url.endsWith("/return")) {
        await send(url.replace("/api/v1", ""), { endedOn: "2026-02-20" });
      }
      return app.request(url, init);
    }, secret);
    const handler = createMcpHandler(() =>
      createMcpServer({
        api,
        access: "write",
        address: "",
        issuePass: () => ({ secret: "", expiresAt: 0 }),
        catalogues: () => loadCatalogues({}),
      }),
    );
    const { call } = await connectMcp(
      { request: (path, init) => handler.fetch(new Request(path, init)) },
      "unused",
    );
    const { data } = await call("return_book", {
      bookId: id,
      direction: "lent",
      day: "2026-03-01",
    });
    expect(data).toMatchObject({
      done: true,
      loan: { returnedOn: "2026-02-20" },
      notes: [
        "Nothing was changed: that loan was already returned on 2026-02-20. The person can correct the day in the app.",
      ],
    });
  });

  it("asks which of several loans ended, and keeps the day of one returned already", async () => {
    const { add, addCopy, borrow, lend, giveBack, open } = await setup();
    const { id, copyIds } = await add();
    await addCopy(id, {});
    await borrow(id);
    await lend(id, { copyId: copyIds[0] });
    await lend(id, { person: "Ben" });
    const { data } = await giveBack(id);
    expect(data).toMatchObject({ done: false, reason: "which_loan" });
    expect(
      data.loans.map((loan: { person: string }) => loan.person).sort(),
    ).toEqual(["Anna", "Ben"]);
    const loanId = data.loans.find(
      (loan: { person: string }) => loan.person === "Anna",
    ).id;

    await giveBack(id, { loanId });
    const again = await giveBack(id, { loanId, day: "2026-03-02" });
    expect(again.data).toMatchObject({
      done: true,
      loan: { returnedOn: "2026-03-01" },
      notes: [
        "Nothing was changed: that loan was already returned on 2026-03-01. The person can correct the day in the app.",
      ],
    });
    expect(await open("borrowed")).toHaveLength(1);
    expect(await open()).toHaveLength(1);
  });

  it("refuses a loan of another book and a day before the start", async () => {
    const { add, lend, giveBack, open } = await setup();
    const emma = await add();
    const momo = await add({ title: "Momo", copy: {} });
    await lend(emma.id);
    await lend(momo.id);
    const [other, own] = await open().then((loans) =>
      [momo.id, emma.id].map(
        (id) =>
          loans.find((l: { book: { id: string } }) => l.book.id === id).id,
      ),
    );
    const { data } = await giveBack(emma.id, { loanId: other });
    expect(data.error).toMatchObject({
      code: "unknown_loan",
      loans: [{ id: own }],
    });
    const early = await giveBack(emma.id, { day: "2026-01-01" });
    expect(early.data.error.code).toBe("ends_before_start");
    expect(await open()).toHaveLength(2);
  });
});

describe("list_loans", () => {
  it("lists a kind of loan, overdue ones first and marked", async () => {
    const { add, borrow, call, giveBack } = await setup();
    const titles = ["Emma", "Momo", "Dune"];
    const ids: string[] = [];
    for (const [i, title] of titles.entries()) {
      const { id } = await add({ title, wantToRead: true });
      await borrow(id, {
        startedOn: `2026-01-0${i + 1}`,
        dueOn: i === 0 ? "2026-02-01" : null,
      });
      ids.push(id);
    }
    const list = async (args: object) =>
      (await call("list_loans", { list: "borrowed", ...args })).data;
    const seen = (data: { loans: { book: { title: string } }[] }) =>
      data.loans.map((loan) => loan.book.title);

    const first = await list({ today: "2026-03-01", limit: 2 });
    expect(seen(first)).toEqual(["Emma", "Dune"]);
    expect(first.total).toBe(3);
    expect(first.loans.map((l: { overdue?: true }) => l.overdue)).toEqual([
      true,
      undefined,
    ]);
    const next = await list({
      today: "2026-03-01",
      limit: 2,
      cursor: first.nextCursor,
    });
    expect([seen(next), next.nextCursor]).toEqual([["Momo"], null]);
    const plain = await list({});
    expect(seen(plain)).toEqual(["Dune", "Momo", "Emma"]);
    expect(plain.loans[2].overdue).toBeUndefined();

    await giveBack(ids[1] ?? "", { direction: "borrowed" });
    expect(await list({ list: "lent" })).toEqual({
      loans: [],
      total: 0,
      nextCursor: null,
    });
    const returned = await list({ list: "returned", today: "2026-12-01" });
    expect(returned.loans).toEqual([
      expect.objectContaining({
        direction: "borrowed",
        person: "Sophie",
        returnedOn: "2026-03-01",
      }),
    ]);
    expect(returned.loans[0].overdue).toBeUndefined();
  });
});
