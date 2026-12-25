import { type PositionMark, totalAt } from "@hootshelf/core";

export type BookHit = {
  /** The chapter file's place in the spine, and the match in its `textContent`. */
  index: number;
  href: string;
  from: number;
  to: number;
  /** Where the match is in its chapter's text and in the book, 0 to 1. */
  share: number;
  fraction: number;
  chapter: string | null;
  before: string;
  match: string;
  after: string;
};

export type SearchedSection = {
  id: string;
  createDocument?: () => Document | Promise<Document>;
};

/** The phone reader shows as much around a hit. */
const beforeLength = 60;
const afterLength = 120;

export function excerptOf(text: string, from: number, to: number) {
  const tidy = (part: string) => part.replace(/\s+/g, " ");
  const before = tidy(text.slice(0, from)).trimStart();
  return {
    before:
      before.length > beforeLength ? `…${before.slice(-beforeLength)}` : before,
    match: tidy(text.slice(from, to)),
    after: tidy(text.slice(to)).trimEnd().slice(0, afterLength),
  };
}

/** Where each text node starts in the body's `textContent`, as `rangeAt` counts. */
function textStarts(doc: Document) {
  const starts = new Map<Node, number>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let at = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    starts.set(node, at);
    at += (node as Text).length;
  }
  return starts;
}

/**
 * The hits of one chapter file after the other, so they show while the rest is
 * searched. Case and accents do not count.
 */
export async function* searchSections(
  sections: readonly SearchedSection[],
  files: readonly PositionMark[],
  query: string,
  chapterOf: (index: number, range: Range) => string | null,
): AsyncGenerator<BookHit[]> {
  if (!sections.some((section) => section.createDocument)) {
    throw new Error("This book cannot be searched");
  }
  // Loaded with the first search, like the rest of foliate-js.
  const [{ searchMatcher }, { textWalker }] = await Promise.all([
    import("foliate-js/search.js"),
    import("foliate-js/text-walker.js"),
  ]);
  const matches = searchMatcher(textWalker, {});
  const needle = query.replace(/\s+/g, " ");
  for (const [index, section] of sections.entries()) {
    const doc = await section.createDocument?.();
    if (!doc?.body) continue;
    const text = doc.body.textContent ?? "";
    const starts = textStarts(doc);
    const hits: BookHit[] = [];
    for (const { range } of matches(doc, needle)) {
      const start = starts.get(range.startContainer);
      const end = starts.get(range.endContainer);
      if (start === undefined || end === undefined) continue;
      const from = start + range.startOffset;
      const to = end + range.endOffset;
      const share = from / text.length;
      hits.push({
        index,
        href: section.id,
        from,
        to,
        share,
        fraction: totalAt(files, section.id, share) ?? 0,
        chapter: chapterOf(index, range),
        ...excerptOf(text, from, to),
      });
    }
    yield hits;
    // Lets the page paint and take input between files.
    await new Promise((resolve) => setTimeout(resolve));
  }
}
