import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { removeCopy } from "../features/books/copies.ts";
import { createBook } from "../features/books/service.ts";
import { borrowBook, deleteLoan } from "../features/loans/service.ts";
import { clearStatus, setStatus } from "../features/reading/status.ts";
import { createUser, removeUser } from "../features/users/service.ts";
import { createTestApp } from "../test/app.ts";
import { countRows } from "./client.ts";
import { book, copy, loan, reading, user } from "./schema.ts";

const srcDir = join(dirname(fileURLToPath(import.meta.url)), "..");

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "test" || entry.name === "fixtures") continue;
      found.push(...sourceFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      found.push(full);
    }
  }
  return found.sort();
}

/** Extracts each `Promise.all(...)` / `Promise.allSettled(...)` call's body. */
function promiseAllBodies(source: string): string[] {
  const bodies: string[] = [];
  const startPattern = /Promise\.all(?:Settled)?\s*\(/g;
  for (const match of source.matchAll(startPattern)) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    for (let i = open; i < source.length; i++) {
      if (source[i] === "(") depth++;
      else if (source[i] === ")") {
        depth--;
        if (depth === 0) {
          bodies.push(source.slice(open, i + 1));
          break;
        }
      }
    }
  }
  return bodies;
}

describe("synchronous database usage", () => {
  const files = sourceFiles(srcDir);

  it("never awaits a Drizzle query or uses async db.$count in server source", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      const rel = relative(srcDir, file);
      if (/\bawait\s+(?:db|tx)\b/.test(content)) {
        offenders.push(`${rel}: awaits db/tx`);
      }
      if (/\b(?:db|tx)\.\$count\b/.test(content)) {
        offenders.push(`${rel}: uses async $count`);
      }
      for (const body of promiseAllBodies(content)) {
        if (
          /\b(?:db|tx)\s*\.\s*(?:select|selectDistinct|insert|update|delete|\$count)\b/.test(
            body,
          )
        ) {
          offenders.push(`${rel}: wraps db/tx query in Promise.all`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("multi-statement write transactions", () => {
  it("rolls back readings and unreferenced books if removeUser fails deleting the user", async () => {
    const { db, paths, clock, auth } = createTestApp();
    const admin = await createUser(auth, {
      name: "Admin",
      email: "admin@example.net",
      password: "password123",
      role: "admin",
    });
    const member = await createUser(auth, {
      name: "Member",
      email: "member@example.net",
      password: "password123",
      role: "member",
    });
    const bookId = createBook(db, member.id, { title: "Wishlist Only" }, clock);
    setStatus(db, clock, member.id, bookId, "want", null);

    db.$client.exec(`
      create trigger fail_user_delete before delete on user
      begin select raise(abort, 'boom'); end;
    `);

    await expect(
      removeUser(db, paths, clock, admin.id, member.id, false),
    ).rejects.toThrow(/boom/);
    expect(countRows(db, user, eq(user.id, member.id))).toBe(1);
    expect(countRows(db, reading, eq(reading.userId, member.id))).toBe(1);
    expect(countRows(db, book, eq(book.id, bookId))).toBe(1);
  });

  it("rolls back copy deletion if removeCopy fails deleting an unreferenced book", async () => {
    const { db, paths, clock, auth } = createTestApp();
    const admin = await createUser(auth, {
      name: "Admin",
      email: "admin@example.net",
      password: "password123",
      role: "admin",
    });
    const bookId = createBook(
      db,
      admin.id,
      {
        title: "Single Copy",
        copy: { format: "paperback" },
      },
      clock,
    );
    const copyRow = db
      .select({ id: copy.id })
      .from(copy)
      .where(eq(copy.bookId, bookId))
      .get();
    if (!copyRow) throw new Error("expected copy");

    db.$client.exec(`
      create trigger fail_book_delete before delete on book
      begin select raise(abort, 'boom'); end;
    `);

    await expect(
      removeCopy(db, paths, clock, bookId, copyRow.id),
    ).rejects.toThrow(/boom/);
    expect(countRows(db, copy, eq(copy.id, copyRow.id))).toBe(1);
    expect(countRows(db, book, eq(book.id, bookId))).toBe(1);
  });

  it("rolls back loan deletion if deleteLoan fails deleting an unreferenced book", async () => {
    const { db, paths, clock, auth } = createTestApp();
    const admin = await createUser(auth, {
      name: "Admin",
      email: "admin@example.net",
      password: "password123",
      role: "admin",
    });
    const bookId = createBook(db, admin.id, { title: "Borrowed Only" }, clock);
    const loanId = borrowBook(db, bookId, {
      contact: { name: "Lena" },
      startedOn: "2026-01-10",
    });

    db.$client.exec(`
      create trigger fail_book_delete before delete on book
      begin select raise(abort, 'boom'); end;
    `);

    await expect(deleteLoan(db, paths, clock, loanId)).rejects.toThrow(/boom/);
    expect(countRows(db, loan, eq(loan.id, loanId))).toBe(1);
    expect(countRows(db, book, eq(book.id, bookId))).toBe(1);
  });

  it("rolls back reading deletion if clearStatus fails deleting an unreferenced book", async () => {
    const { db, paths, clock, auth } = createTestApp();
    const admin = await createUser(auth, {
      name: "Admin",
      email: "admin@example.net",
      password: "password123",
      role: "admin",
    });
    const bookId = createBook(db, admin.id, { title: "Reading Only" }, clock);
    setStatus(db, clock, admin.id, bookId, "want", null);

    db.$client.exec(`
      create trigger fail_book_delete before delete on book
      begin select raise(abort, 'boom'); end;
    `);

    await expect(
      clearStatus(db, paths, clock, admin.id, bookId),
    ).rejects.toThrow(/boom/);
    expect(countRows(db, reading, eq(reading.bookId, bookId))).toBe(1);
    expect(countRows(db, book, eq(book.id, bookId))).toBe(1);
  });
});
