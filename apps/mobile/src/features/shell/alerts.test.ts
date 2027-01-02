import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const src = join(import.meta.dirname, "../..");

/**
 * The questions that stay: about what nobody can bring back, or what others
 * would notice. Everything else can be undone or says itself how it went.
 */
const questions = {
  "features/books/audiobook-section.tsx": 1,
  // Only for a server that cannot compare.
  "features/books/compare-details.tsx": 1,
  // Replacing a file, and deleting one.
  "features/books/ebook-section.tsx": 2,
  // Of a book with files, which leave the disk.
  // The catalogue's details in place of what was typed.
  "features/books/remove-book.tsx": 1,
  "features/connect/connect-screen.tsx": 1,
  // The same rating, before a finish is taken back.
  "features/finish/finish-moment.tsx": 1,
  // A rating that a server before 1.3 would remove.
  "features/reading/book-reading.tsx": 1,
  "features/session/confirm-sign-out.ts": 1,
  "features/shelf-check/shelf-check-screen.tsx": 1,
  "features/you/activity-screen.tsx": 1,
  // Somebody may have bought it already.
  "features/wishlist/household-wishlists.tsx": 1,
  // A new link, with which the one sent before stops working.
  "features/wishlist/share-sheet.tsx": 1,
  // Admin rights. Removing a user is a sheet.
  "features/you/household-tab.tsx": 1,
  // Every download at once.
  "features/you/this-phone-tab.tsx": 1,
};

test("only the real questions are system alerts", () => {
  const found: Record<string, number> = {};
  for (const name of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(name) || name.endsWith(".test.ts")) continue;
    const alerts = readFileSync(join(src, name), "utf8").match(
      /Alert\.alert\(/g,
    );
    if (alerts) found[name] = alerts.length;
  }
  expect(found).toEqual(questions);
});
