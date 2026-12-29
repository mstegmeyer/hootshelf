/**
 * The most a book takes of each text, in characters: of what a person types,
 * anything beyond is refused; what files and catalogues say is cut.
 */
export const bookLimits = {
  title: 500,
  subtitle: 500,
  authors: { length: 200, count: 20 },
  // A full cast has far more names than a book has authors.
  narrators: { length: 200, count: 100 },
  description: 10_000,
  language: 50,
  seriesName: 200,
};

/** A text cut to `max` characters; undefined when there is none. */
export const cut = (text: string | null | undefined, max: number) =>
  text?.trim().slice(0, max).trim() || undefined;

/**
 * The names in a file's values, each cut to `max` characters. A comma may be
 * part of a name, unless the values are lists; one too long for a name is a
 * list, whoever wrote it.
 */
export const namesOf = (values: string[], max: number, areLists = false) =>
  values
    .flatMap((value) =>
      areLists || value.trim().length > max ? value.split(",") : [value],
    )
    .flatMap((name) => cut(name, max) ?? []);

/** The authors a file names, as many as a book takes. */
export const authorsOf = (values: string[], areLists = false) =>
  namesOf(values, bookLimits.authors.length, areLists).slice(
    0,
    bookLimits.authors.count,
  );
