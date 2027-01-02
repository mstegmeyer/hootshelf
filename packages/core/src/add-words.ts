/**
 * The keys in the `add` texts of the button that adds a book, as it stands and
 * once done, and of the message for it.
 */
export function addWords({
  kind,
  person,
  place,
}: {
  kind: "library" | "borrowed" | "reading-list";
  person?: string | null;
  place?: string | null;
}) {
  if (kind === "borrowed") {
    return {
      idle: person ? "button.borrowed" : "button.borrowedNobody",
      done: "done.borrowed",
      added: "added.borrowed",
      values: { person: person ?? "" },
    } as const;
  }
  if (kind === "reading-list") {
    return {
      idle: "button.wish",
      done: "done.wish",
      added: "added.wish",
      values: {},
    } as const;
  }
  return place
    ? ({
        idle: "button.place",
        done: "done.place",
        added: "added.place",
        values: { place },
      } as const)
    : ({
        idle: "button.library",
        done: "done.library",
        added: "added.library",
        values: {},
      } as const);
}
