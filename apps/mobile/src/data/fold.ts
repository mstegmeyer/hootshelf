// The server's `fold` from apps/server/src/features/books/fold.ts, which the
// search query and the people's order have to apply the same way. The book's
// folded title, sort key and search text come from the server with the pull.

// Letters that Unicode does not decompose into a base letter and a mark.
const baseLetters: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
};

/**
 * Text as search and sorting compare it: accents and umlauts become their
 * base letter and every letter lower case, so "Émile" folds to "emile" and
 * "Strauß" to "strauss" (but "Müller" to "muller", not "mueller").
 */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[ßæœøłđ]/g, (letter) => baseLetters[letter] ?? letter);
}
