import { searchQuery } from "@hootshelf/core";
import type { Catalogues } from "../../config.ts";
import { type EditionCover, openLibrary } from "./open-library.ts";
import { askAll, isOn, previewOf, sourcesForIsbn } from "./service.ts";
import type { SourceName } from "./source.ts";

const maxOtherEditions = 30;

export type CoverChoice = {
  url: string;
  previewUrl: string;
  source: SourceName;
  /** Whether the cover is stated for one of the ISBNs asked for. */
  sameEdition: boolean;
  publishedYear: number | null;
  language: string | null;
};

const smallerPreview = (url: string) => url.replace(/-L\.jpg$/, "-M.jpg");

/**
 * Every cover the catalogues have for the ISBNs, then those of the works'
 * other editions: the ones in `language` first, the newest first. When there are
 * no ISBNs, or every catalogue answered and there is none, those that Open
 * Library finds for `wanted`, marked with `byTitle`: a title search also finds
 * other books, so they are only ever offered.
 * `incomplete` when a catalogue did not answer.
 */
export async function findCovers(
  catalogues: Catalogues,
  isbns: string[],
  language: string | null,
  wanted?: { title: string; authors: string[] },
): Promise<{ items: CoverChoice[]; incomplete: boolean; byTitle: boolean }> {
  const ol = openLibrary(catalogues.openLibrary, catalogues.openLibraryCovers);
  const perIsbn = await Promise.all(
    isbns.map(async (isbn13) => {
      const [stated, editions] = await Promise.all([
        askAll(sourcesForIsbn(catalogues, isbn13), async (source) => ({
          source: source.name,
          found: await source.byIsbn(isbn13),
        })),
        isOn("openlibrary", catalogues)
          ? askAll([ol], () => ol.editionCovers(isbn13))
          : { anyFailed: false, answers: [] },
      ]);
      return { stated, editions };
    }),
  );

  const choices = new Map<string, CoverChoice>();
  const add = (
    url: string,
    source: SourceName,
    sameEdition: boolean,
    about: Pick<CoverChoice, "publishedYear" | "language">,
  ) => {
    if (choices.has(url)) return;
    choices.set(url, {
      url,
      previewUrl: smallerPreview(previewOf(catalogues, url) ?? url),
      source,
      sameEdition,
      publishedYear: about.publishedYear,
      language: about.language,
    });
  };

  for (const { source, found } of perIsbn.flatMap((p) => p.stated.answers)) {
    if (found?.coverUrl) add(found.coverUrl, source, true, found);
  }
  const editions = perIsbn.flatMap((p) => p.editions.answers.flat());
  const isSame = (edition: EditionCover) =>
    edition.isbns.some((isbn) => isbns.includes(isbn));
  for (const edition of editions.filter(isSame)) {
    add(edition.coverUrl, "openlibrary", true, edition);
  }
  const isInLanguage = (edition: EditionCover) =>
    Number(language !== null && edition.language === language);
  const others = editions
    .filter((edition) => !isSame(edition))
    .sort(
      (a, b) =>
        isInLanguage(b) - isInLanguage(a) ||
        (b.publishedYear ?? 0) - (a.publishedYear ?? 0),
    );
  for (const edition of others) {
    add(edition.coverUrl, "openlibrary", false, edition);
  }

  let incomplete = perIsbn.some(
    (p) => p.stated.anyFailed || p.editions.anyFailed,
  );
  let byTitle = false;
  // A catalogue that did not answer may have the cover: no stand-ins then.
  const nothing = !choices.size && !incomplete;
  if (nothing && wanted && isOn("openlibrary", catalogues)) {
    const { anyFailed, answers } = await askAll(
      [ol],
      async () => (await ol.search?.(searchQuery(wanted))) ?? [],
    );
    for (const found of answers.flat()) {
      if (found.coverUrl) add(found.coverUrl, "openlibrary", false, found);
    }
    incomplete = anyFailed;
    byTitle = choices.size > 0;
  }

  const items = [...choices.values()];
  return {
    items: [
      ...items.filter((item) => item.sameEdition),
      ...items.filter((item) => !item.sameEdition).slice(0, maxOtherEditions),
    ],
    incomplete,
    byTitle,
  };
}
