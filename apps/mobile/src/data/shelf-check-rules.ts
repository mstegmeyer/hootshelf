/** What the person did in a check; everything else is worked out from it. */
export type CheckInput = {
  /** ISBN-13s in the order they were scanned, repeats kept. */
  scans: string[];
  /** Copies ticked by hand. */
  ticked: string[];
  /** ISBNs the person said are another edition's of a book, by its id. */
  same: Record<string, string>;
  /** Copies this check moved, with the place each had before. */
  moved: Record<string, string | null>;
};

export type ShelfCopy = {
  id: string;
  locationId: string | null;
  lent: boolean;
};

export type ShelfBook = {
  id: string;
  isbns: string[];
  /** The oldest first. */
  copies: ShelfCopy[];
  borrowed: boolean;
};

export type ShelfGroup = "missing" | "elsewhere" | "unknown" | "lent" | "here";

export type ShelfRow<B extends ShelfBook> = {
  /** The copy's id, a book's that has none, or an ISBN no book has. */
  key: string;
  group: ShelfGroup;
  book: B | null;
  copy: B["copies"][number] | null;
  /** What found it; null when nothing or a tick did. */
  isbn13: string | null;
  /** The place it counts by, the one before this check moved it. */
  placeBefore: string | null;
  /** The difference is put right, or waits on the "To add" list. */
  settled: boolean;
};

export type ScanAnswer<B extends ShelfBook> = {
  /** "another": a further copy of a book found here before. */
  kind: "here" | "again" | "another" | "elsewhere" | "unknown";
  row: ShelfRow<B>;
  /** Of the book's copies that should be here, those found so far. */
  number: number;
  count: number;
};

/** A difference nobody has put right yet. */
export const isOpen = (row: ShelfRow<ShelfBook>) =>
  !row.settled && ["missing", "elsewhere", "unknown"].includes(row.group);

/**
 * Compares the scans and ticks with the copies that should stand in the
 * places of `scope`. `answer` is what the last scan found.
 */
export function compareShelf<B extends ShelfBook>({
  scope,
  check,
  books,
  toAdd = [],
}: {
  scope: string[];
  check: CheckInput;
  books: B[];
  /** ISBNs waiting on the "To add" list. */
  toAdd?: string[];
}) {
  type Copy = B["copies"][number];
  type Row = ShelfRow<B>;

  const placeBefore = (copy: Copy) =>
    copy.id in check.moved ? (check.moved[copy.id] ?? null) : copy.locationId;
  const inScope = (copy: Copy) => {
    const place = placeBefore(copy);
    return place !== null && scope.includes(place);
  };
  // Lent copies are listed but never counted.
  const expected = (copy: Copy) => inScope(copy) && !copy.lent;

  const byId = new Map(books.map((book) => [book.id, book]));
  const byIsbn = new Map(
    books.flatMap((book) => book.isbns.map((isbn) => [isbn, book])),
  );
  const bookOf = (isbn: string) =>
    byId.get(check.same[isbn] ?? "") ?? byIsbn.get(isbn);

  /** Which of a book's copies a scan finds: the lowest, then the oldest. */
  const rank = (copy: Copy) => {
    if (check.ticked.includes(copy.id)) return 0;
    if (inScope(copy)) return copy.lent ? 2 : 1;
    return (placeBefore(copy) === null ? 3 : 5) + (copy.lent ? 1 : 0);
  };

  const copyRow = (
    group: ShelfGroup,
    book: B,
    copy: Copy,
    isbn13: string | null = null,
  ): Row => ({
    key: copy.id,
    group,
    book,
    copy,
    isbn13,
    placeBefore: placeBefore(copy),
    settled: copy.locationId !== placeBefore(copy),
  });
  const foundGroup = (copy: Copy) => (inScope(copy) ? "here" : "elsewhere");

  const found = new Map<string, Row>();
  for (const book of books) {
    for (const copy of book.copies) {
      if (check.ticked.includes(copy.id)) {
        found.set(copy.id, copyRow(foundGroup(copy), book, copy));
      }
    }
  }

  const scannedCopies = new Set<string>();
  const lastFoundBy = new Map<string, Row>();
  const scan = (isbn: string): ScanAnswer<B> => {
    const book = bookOf(isbn);
    const before = lastFoundBy.get(isbn);
    // The same barcode again is most likely the same book held up twice, so
    // it stands only for a further copy that is missing here.
    const next = book?.copies
      .filter((copy) => !scannedCopies.has(copy.id))
      .filter((copy) => !before || expected(copy))
      .sort((a, b) => rank(a) - rank(b))[0];
    const known =
      before ??
      [...found.values()].find(
        (row) => row.key === isbn || (book && row.book === book),
      );
    const repeated = !next && known !== undefined;
    const row: Row = next
      ? copyRow(foundGroup(next), book as B, next, isbn)
      : (known ?? {
          key: book?.id ?? isbn,
          group: book?.borrowed ? "here" : "unknown",
          book: book ?? null,
          copy: null,
          isbn13: isbn,
          placeBefore: null,
          settled: toAdd.includes(isbn),
        });
    const here = book?.copies.filter(expected) ?? [];
    const further =
      next !== undefined &&
      expected(next) &&
      !found.has(next.id) &&
      here.some((copy) => found.has(copy.id));

    if (next) scannedCopies.add(next.id);
    lastFoundBy.set(isbn, row);
    found.set(row.key, row);
    return {
      kind:
        row.group === "elsewhere" || row.group === "unknown"
          ? row.settled
            ? "again"
            : row.group
          : repeated
            ? "again"
            : further
              ? "another"
              : "here",
      row,
      number: here.filter((copy) => found.has(copy.id)).length,
      count: here.length,
    };
  };

  let answer: ScanAnswer<B> | null = null;
  for (const isbn of check.scans) answer = scan(isbn);

  const rows: Row[] = [
    ...[...found.values()].filter(
      (row) => row.group !== "here" || row.copy === null,
    ),
    ...books.flatMap((book) =>
      book.copies
        .filter(inScope)
        .map(
          (copy) =>
            found.get(copy.id) ??
            copyRow(copy.lent ? "lent" : "missing", book, copy),
        ),
    ),
  ];
  const total = books.flatMap((book) => book.copies.filter(expected));
  return {
    rows,
    answer,
    total: total.length,
    found: total.filter((copy) => found.has(copy.id)).length,
    open: rows.filter(isOpen).length,
  };
}

/**
 * The scans and ticks without the one that found `row`. The scans of a book
 * cannot be told apart, so its other copies found so far become ticks.
 */
export function takeBack<B extends ShelfBook>(
  check: CheckInput,
  rows: ShelfRow<B>[],
  { key, book }: { key: string; book: B },
): Pick<CheckInput, "scans" | "ticked"> {
  const others = rows.filter(
    (row) =>
      row.copy !== null &&
      row.book?.id === book.id &&
      (row.group === "here" || row.group === "elsewhere"),
  );
  return {
    scans: check.scans.filter(
      (isbn) => check.same[isbn] !== book.id && !book.isbns.includes(isbn),
    ),
    ticked: [
      ...new Set([...check.ticked, ...others.map((row) => row.key)]),
    ].filter((id) => id !== key),
  };
}
