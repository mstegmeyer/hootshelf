import { expect, it } from "vitest";

const sources = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

// Not `aria-disabled`, which keeps the focus.
const switchedOff =
  /(?<!-)\bdisabled=\{[^}]*\b(isPending|pending|busy|saving)\b[^}]*\}/g;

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
