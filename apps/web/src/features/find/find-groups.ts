import { fold, isInLibrary, parseBookQuery } from "@hootshelf/core";
import type { Candidate } from "../books/queries";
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
  wished: ReadingItem[];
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

/** The catalogues' books that the household does not have. */
function offeredOf({ candidates, owned, held }: FindInput) {
  const isbns = new Set(owned.flatMap((item) => item.isbns));
  const names = new Set(owned.map((item) => nameOf(item.title, item.authors)));
  return candidates
    .filter(
      ({ title, authors, isbn13, matches }) =>
        !(isbn13 && isbns.has(isbn13)) &&
        !names.has(nameOf(title, authors)) &&
        !isInLibrary({
          title,
          matches: matches.filter(({ book }) => !held(book.id)),
        }),
    )
    .slice(0, offeredShown);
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

  const isIsbn = parseBookQuery(q)?.kind === "isbn";
  const yours = input.owned.slice(0, yoursShown).map(ownHit);
  if (input.total > yours.length) {
    yours.push({ key: "all", kind: "all", total: input.total });
  }
  add("yours", [
    ...yours,
    ...input.wished.map(
      (item): Hit => ({
        key: `wished:${item.book.id}`,
        kind: "wished",
        item,
      }),
    ),
  ]);
  add(
    "people",
    input.people.map((person) => ({
      key: `person:${person.id}`,
      kind: "person",
      person,
    })),
  );

  const found = offeredOf(input);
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
  if (input.catalogueSilent) add("silent", [byHand]);
  else if (
    input.settled &&
    yours.length + input.wished.length + found.length === 0 &&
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

  const asked = fold(q);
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
