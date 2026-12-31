import { expect, it } from "vitest";

const sources = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

// Not `aria-disabled`, which keeps the focus. This only knows these names: a
// value that is handed on under another one, such as `readOnly`, gets past it.
const names = [
  "isPending",
  "pending",
  "busy",
  "saving",
  "applying",
  "parsing",
  "resuming",
  "lookingUp",
  "isFetching",
  "isFetchingNextPage",
];
const switchedOff = new RegExp(
  `(?<!-)\\bdisabled=\\{[^}]*\\b(${names.join("|")})\\b[^}]*\\}`,
  "g",
);

// A menu closes when one of its items is chosen, so no focus is lost there.
const inMenus = [
  "/src/features/books/copies-and-files.tsx: disabled={ebookUpload.pending}",
  "/src/features/books/ebook-section.tsx: disabled={upload.pending}",
  "/src/features/reader/reader-page.tsx: disabled={pending}",
];

it("nothing is `disabled` while it saves, which would drop the focus", () => {
  const offenders = Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(switchedOff)].map(
      ([match]) => `${file}: ${match.replace(/\s+/g, " ")}`,
    ),
  );
  expect(offenders.filter((found) => !inMenus.includes(found))).toEqual([]);
});
