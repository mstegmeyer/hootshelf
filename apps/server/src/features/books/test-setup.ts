import { contact, loan, reading, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";

export type Book = {
  id: string;
  duration: number | null;
  copies: { id: string; location: { path: string[] } | null }[];
};

export async function setup(env: Record<string, string> = {}) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const userId = app.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return { status: res.status, body: await res.json() };
  };
  const addBook = async (input: Record<string, unknown>) => {
    const res = await call("/books", "POST", { copy: {}, ...input });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body as Book;
  };
  const titles = async (query = "") =>
    (await call(`/books?${query}`)).body.items.map(
      (b: { title: string }) => b.title,
    );
  const lend = (bookId: string, copyId: string, endedOn?: string) => {
    const lena = app.db
      .insert(contact)
      .values({ name: "Lena K." })
      .returning()
      .get();
    app.db
      .insert(loan)
      .values({
        direction: "lent",
        bookId,
        copyId,
        contactId: lena.id,
        startedOn: "2026-10-02",
        endedOn,
      })
      .run();
  };
  const read = (bookId: string, status: "want" | "reading" | "read") =>
    app.db.insert(reading).values({ userId, bookId, status }).returning().get();
  return { ...app, token, call, addBook, titles, lend, read };
}

export async function shelves() {
  const app = await setup();
  const place = async (name: string, parentId?: string) =>
    (await app.call("/locations", "POST", { name, parentId })).body as {
      id: string;
    };
  const home = await place("Home");
  const shelf = await place("Shelf", home.id);
  const study = await place("Study");
  const where = async (id: string) =>
    ((await app.call(`/books/${id}`)).body as Book).copies.map(
      (c) => c.location?.path.join(" / ") ?? null,
    );
  return { ...app, home, shelf, study, where };
}
