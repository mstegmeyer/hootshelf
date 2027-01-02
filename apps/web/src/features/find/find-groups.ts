import {
  fold,
  isCertainMatch,
  parseBookQuery,
  type Standing,
  whereItStands,
} from "@hootshelf/core";
import type { BookMatch, Candidate } from "../books/queries";
import type { LibraryItem } from "../library/queries";
import type { ReadingItem } from "../reading/queries";

const yoursShown = 6;
const openShown = 3;
const offeredShown = 6;

export type Person = { id: string; name: string; member: boolean };

export type Command = { key: string; label: string };

export type Hit = { key: string } & (
  | { kind: "open"; item: ReadingItem }
  | { kind: "own" | "suggested"; item: LibraryItem }
  | { kind: "all"; total: number }
  | { kind: "wished"; item: ReadingItem }
  | { kind: "held"; book: BookMatch["book"]; standing: Standing }
  | { kind: "person"; person: Person }
  | { kind: "offered"; candidate: Candidate; wish: boolean; isIsbn: boolean }
  | { kind: "command"; command: Command }
);

export type Heading =
  | "open"
  | "yours"
  | "people"
  | "offered"
  | "didYouMean"
  | "notListed"
  | "silent"
  | "failed"
  | "do";

export type Group = { heading: Heading; hits: Hit[] };

export type FindInput = {
  q: string;
  /** Opened to wish for a book. */
  wish: boolean;
  open: ReadingItem[];
  owned: LibraryItem[];
  /** How many of one's own there are, beyond those in `owned`. */
  total: number;
  /** The wishes whose words match `q`. */
  wished: ReadingItem[];
  wishes: ReadingItem[];
  /** One's own books for `q` cannot be known. */
  ownFailed: boolean;
  suggested: LibraryItem[];
  people: Person[];
  candidates: Candidate[];
  catalogueSilent: boolean;
  /** Nothing more is to come for `q`. */
  settled: boolean;
  commands: Command[];
  /** Whether a book is about to be removed. */
  held: (bookId: string) => boolean;
};

const nameOf = (title: string, authors: readonly string[]) =>
  fold(`${title}\n${authors[0] ?? ""}`);

/**
 * The catalogues' books sorted into those the household does not have, and
 * what it has or wishes for that is not listed for these words already.
 */
function sortCandidates({
  candidates,
  owned,
  wished,
  wishes,
  held,
}: FindInput) {
  const isbns = new Set(owned.flatMap((item) => item.isbns));
  const names = new Set(owned.map((item) => nameOf(item.title, item.authors)));
  const listed = new Set([
    ...owned.map((item) => item.id),
    ...wished.map((item) => item.book.id),
  ]);
  const found: Candidate[] = [];
  const standing: Hit[] = [];
  const alsoWished: ReadingItem[] = [];
  for (const candidate of candidates) {
    const { title, authors, isbn13, matches } = candidate;
    const certain = matches.filter(
      (match) => !held(match.book.id) && isCertainMatch(title, match),
    );
    const at = whereItStands(certain);
    const match = certain.find(({ book }) => book.id === at?.bookId);
    if (at && match) {
      if (!listed.has(at.bookId)) {
        listed.add(at.bookId);
        standing.push({
          key: `held:${at.bookId}`,
          kind: "held",
          book: match.book,
          standing: at,
        });
      }
      continue;
    }
    const wish = wishes.find(
      ({ book }) =>
        certain.some((match) => match.book.id === book.id) ||
        nameOf(book.title, book.authors) === nameOf(title, authors),
    );
    if (wish) {
      if (!listed.has(wish.book.id)) {
        listed.add(wish.book.id);
        alsoWished.push(wish);
      }
      continue;
    }
    if (isbn13 && isbns.has(isbn13)) continue;
    if (!names.has(nameOf(title, authors))) found.push(candidate);
  }
  return { found: found.slice(0, offeredShown), standing, alsoWished };
}

const commandHit = (command: Command): Hit => ({
  key: `do:${command.key}`,
  kind: "command",
  command,
});

const ownHit = (item: LibraryItem): Hit => ({
  key: `own:${item.id}`,
  kind: "own",
  item,
});

const titleOf = (hit: Hit) => {
  if (hit.kind === "own") return hit.item.title;
  if (hit.kind === "wished") return hit.item.book.title;
  if (hit.kind === "held") return hit.book.title;
};

/** What the field shows, in its order. */
export function findGroups(input: FindInput): Group[] {
  const q = input.q.trim();
  const groups: Group[] = [];
  const add = (heading: Heading, hits: Hit[]) => {
    if (hits.length > 0) groups.push({ heading, hits });
  };
  if (!q) {
    add(
      "open",
      input.open
        .slice(0, openShown)
        .map((item) => ({ key: `open:${item.book.id}`, kind: "open", item })),
    );
    add("do", input.commands.map(commandHit));
    return groups;
  }

  const asked = fold(q);
  // A title that is the words typed stands first, so that Enter opens it.
  const isAsked = (title = "") => Number(fold(title) === asked);
  const isIsbn = parseBookQuery(q)?.kind === "isbn";
  const { found, standing, alsoWished } = sortCandidates(input);
  const yours = input.owned
    .toSorted((a, b) => isAsked(b.title) - isAsked(a.title))
    .slice(0, yoursShown)
    .map(ownHit);
  yours.push(...standing);
  if (input.total > Math.min(input.owned.length, yoursShown)) {
    yours.push({ key: "all", kind: "all", total: input.total });
  }
  const wished = [...input.wished, ...alsoWished];
  const wishedHits = wished.map(
    (item): Hit => ({
      key: `wished:${item.book.id}`,
      kind: "wished",
      item,
    }),
  );
  add(
    "yours",
    [...yours, ...wishedHits].sort(
      (a, b) => isAsked(titleOf(b)) - isAsked(titleOf(a)),
    ),
  );
  add(
    "people",
    input.people.map((person) => ({
      key: `person:${person.id}`,
      kind: "person",
      person,
    })),
  );

  const offer = (candidate: Candidate, index: number, wish: boolean): Hit => ({
    key: `offered:${index}:${wish}`,
    kind: "offered",
    candidate,
    wish,
    isIsbn,
  });
  const [first] = found;
  add(
    "offered",
    isIsbn && first && !input.wish
      ? [offer(first, 0, false), offer(first, 0, true)]
      : found.map((candidate, index) => offer(candidate, index, input.wish)),
  );

  // Its words are those of where it stands, not those of the command.
  const byHand: Hit = {
    key: "by-hand",
    kind: "command",
    command: { key: "hand", label: "" },
  };
  if (input.ownFailed) {
    add("failed", [
      {
        key: "retry",
        kind: "command",
        command: { key: "retry", label: "" },
      },
    ]);
  }
  if (input.catalogueSilent) {
    // Below typing it by hand, which Enter keeps taking.
    add("silent", [
      byHand,
      {
        key: "ask-catalogues",
        kind: "command",
        command: { key: "ask-catalogues", label: "" },
      },
    ]);
  } else if (
    !input.ownFailed &&
    input.settled &&
    yours.length + wished.length + found.length === 0 &&
    input.people.length === 0
  ) {
    add(
      "didYouMean",
      input.suggested.map((item) => ({
        key: `suggested:${item.id}`,
        kind: "suggested",
        item,
      })),
    );
    add("notListed", [byHand]);
  }

  add(
    "do",
    isIsbn
      ? []
      : input.commands
          .filter((command) => fold(command.label).includes(asked))
          .map(commandHit),
  );
  return groups;
}
