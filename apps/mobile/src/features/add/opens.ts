export type AddParams = {
  card?: string;
  lookupIsbn?: string;
  title?: string;
  isbn?: string;
  tab?: "manual" | "upload";
  entry?: string;
  own?: string;
  locationId?: string;
};

/**
 * What `/add-book` shows without a book handed over. `listed` is the ISBN of
 * the "To add" entry it names. With nothing to show a card of, it is Find.
 */
export function opens(params: AddParams, listed?: string) {
  if (params.tab === "upload") return { kind: "file" as const };
  const isbn = listed ?? params.isbn;
  if (isbn) return { kind: "byHand" as const, values: { isbns: [isbn] } };
  if (params.tab === "manual") {
    return { kind: "byHand" as const, values: { title: params.title } };
  }
  if (params.lookupIsbn || params.title) return { kind: "lookup" as const };
  return { kind: "find" as const };
}
