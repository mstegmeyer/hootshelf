import { fold } from "./fold.ts";

// Files name books less tidily than catalogues do: "The Legacy (Off-Campus
// Book 5)", "Off Campus 02 - The Mistake", "Kennedy, Elle".

type Named = { title: string; subtitle?: string | null; authors: string[] };

const bracketsAtEnd = /[([][^()[\]]*[)\]][\s*]*$/;
/** At most two digits after zeros, which keeps "Fahrenheit 451 - Roman" a title. */
const seriesPrefix = /^(?:\D*\D\s?)?0*\d{1,2}\s+[-–—]\s+(?=\S)/;
const subtitleStart = /:\s+|\s[-–—]\s+/;

const wordsOf = (text: string): string[] =>
  fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];

function partsOf({ title, subtitle }: Named) {
  let tidy = "";
  let shorter = title.trim();
  while (shorter && shorter !== tidy) {
    tidy = shorter;
    shorter = tidy.replace(bracketsAtEnd, "").trimEnd();
  }
  tidy = tidy.replace(seriesPrefix, "");
  const [main = tidy] = tidy.split(subtitleStart, 1);
  return { main, rest: `${tidy.slice(main.length)} ${subtitle ?? ""}` };
}

function comparable(named: Named) {
  const { main, rest } = partsOf(named);
  const words = wordsOf(main);
  const more = wordsOf(rest);
  return {
    main: words.join(" "),
    full: [...words, ...more].join(" "),
    hasSubtitle: more.length > 0,
  };
}

const authorWords = (author: string) => wordsOf(author.replace(/^by\s/i, ""));

/**
 * Whether two names may be the same person's: the words of the shorter are in
 * the longer, in any order, and an initial stands for a word it starts.
 */
function isSameAuthor(a: string, b: string) {
  const [x, y] = [authorWords(a), authorWords(b)];
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  const fits = (word: string) =>
    long.some(
      (other) =>
        other === word ||
        (word.length === 1 && other.startsWith(word)) ||
        (other.length === 1 && word.startsWith(other)),
    );
  return (
    short.every(fits) &&
    short.some((word) => word.length > 1 && long.includes(word))
  );
}

/** Whether both have the same title, apart from their subtitles. */
export function sharesMainTitle(wanted: Named, found: Named) {
  const [a, b] = [comparable(wanted), comparable(found)];
  return a.main !== "" && (a.main === b.main || a.full === b.full);
}

/**
 * Whether the book of a file's ISBN may be the file's: either the title or an
 * author fits. A translation shares only the author; when neither fits, the
 * ISBN is most likely another book's.
 */
export const mayBeSameBook = (wanted: Named, found: Named) =>
  sharesMainTitle(wanted, found) ||
  wanted.authors.some((author) =>
    found.authors.some((other) => isSameAuthor(author, other)),
  );

/**
 * Whether what a search found is the wanted book beyond doubt, if not the same
 * edition: title and first author fit, and so do the subtitles where both have
 * one, which may be all that tells the books of a series apart.
 */
export function isSureMatch(wanted: Named, found: Named) {
  const [a, b] = [comparable(wanted), comparable(found)];
  const sameTitle =
    a.full === b.full ||
    (a.main === b.main && !(a.hasSubtitle && b.hasSubtitle));
  const [author] = wanted.authors;
  return (
    a.main !== "" &&
    sameTitle &&
    author !== undefined &&
    found.authors.some((other) => isSameAuthor(author, other))
  );
}

/**
 * What to search the catalogues for: the title without brackets, series number
 * and subtitle, and the first author without initials, which some catalogues
 * know only written out.
 */
export function searchQuery(wanted: Named) {
  const author = (wanted.authors[0] ?? "")
    .replace(/^by\s/i, "")
    .match(/[\p{L}\p{N}'’-]{2,}/gu);
  return [partsOf(wanted).main, ...(author ?? [])].join(" ");
}
