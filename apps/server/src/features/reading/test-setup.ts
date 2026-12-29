import type { Clock } from "../../clock.ts";
import { contact, loan } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { clientToday as today } from "../../test/dates.ts";
import type { BookInput } from "../books/service.ts";

export type State = {
  current: {
    id: string;
    status: string;
    format: string | null;
    startedOn: string | null;
    endedOn: string | null;
    page: number | null;
    time?: number | null;
  } | null;
  earlier: { status: string; endedOn: string | null; format: string | null }[];
  onWishlist: boolean;
  borrowedFrom: string | null;
};

export async function setup(clock?: Clock, env: Record<string, string> = {}) {
  const app = createTestApp(env, { clock });
  const adminToken = await app.setupAdmin();
  const as = (token: string) => {
    const call = async (path: string, method = "GET", body?: unknown) => {
      const res = await app.request(`/api/v1${path}`, { method, token, body });
      const answer = res.status === 204 ? null : await res.json();
      return { status: res.status, body: answer };
    };
    const state = async (bookId: string) =>
      (await call(`/reading/books/${bookId}`)).body as State;
    return {
      token,
      call,
      state,
      setStatus: (bookId: string, status: string, date = today()) =>
        call(`/reading/books/${bookId}`, "PUT", { status, date }),
      finish: (bookId: string, date: string | null, pageCount?: number) =>
        call(`/reading/books/${bookId}/finish`, "POST", { date, pageCount }),
      progress: (bookId: string, date: string, page: number) =>
        call(`/reading/books/${bookId}/progress`, "POST", { date, page }),
      clear: (bookId: string) => call(`/reading/books/${bookId}`, "DELETE"),
    };
  };
  const admin = as(adminToken);
  /** Without an ownership the book is only in the database, in no list. */
  const addBook = async (input: Record<string, unknown>) => {
    const owned = ["copy", "borrowedFrom", "wantToRead", "upload"];
    if (!owned.some((key) => key in input)) {
      return bareBook(app.db, input as BookInput);
    }
    const res = await admin.call("/books", "POST", input);
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body.id as string;
  };
  const addMember = async (name: string, email: string) => {
    await admin.call("/users", "POST", {
      name,
      email,
      password: "password123",
    });
    const { token } = await app.signIn(email, "password123");
    return as(token ?? "");
  };
  const borrow = (bookId: string, endedOn?: string) => {
    const lender = app.db
      .insert(contact)
      .values({ name: "Lena" })
      .returning()
      .get();
    app.db
      .insert(loan)
      .values({
        direction: "borrowed",
        bookId,
        contactId: lender.id,
        startedOn: "2026-10-01",
        endedOn,
      })
      .run();
  };
  return { ...app, ...admin, adminToken, addBook, addMember, borrow };
}
