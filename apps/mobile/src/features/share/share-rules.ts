/** The ISBN of a shared page; `unknown` where no catalogue has it. */
export type Looked = { isbn13: string; unknown: boolean };

/** The card to type into keeps what was looked up. */
export const byHandAfter = (looked?: Looked) => ({
  kind: "by-hand" as const,
  isbn13: looked?.isbn13,
  unknown: looked?.unknown ?? false,
});

/** Without the server only an ISBN can wait for it. */
export const searchUnreachable = (looked?: Looked) =>
  looked
    ? { kind: "keep" as const, isbn13: looked.isbn13 }
    : { kind: "offline-no-isbn" as const };
