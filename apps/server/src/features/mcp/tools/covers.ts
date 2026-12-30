import type { InferResponseType } from "hono/client";
import { z } from "zod";
import type { Catalogues } from "../../../config.ts";
import { notAskedForCovers } from "../../books/refresh.ts";
import { maxIsbns } from "../../metadata/routes.ts";
import { downloadCover } from "../../metadata/service.ts";
import { type Api, Refusal, unwrap } from "../api.ts";
import { bookId } from "../inputs.ts";
import { defineTool, Illustrated } from "../tool.ts";

/** claude.ai takes about 150,000 characters as a tool's answer. */
const maxCharacters = 140_000;

/** How many pictures one look-up loads from the catalogues. */
const maxChoices = 8;

const charactersOf = (picture: Uint8Array) => Math.ceil(picture.length / 3) * 4;

async function coverImage(api: Api, id: string) {
  const res = await api.books[":id"].cover.$get({ param: { id }, query: {} });
  if (!res.ok) await unwrap(Promise.resolve(res));
  return new Uint8Array(await res.arrayBuffer());
}

async function preview(image: Uint8Array) {
  const { default: sharp } = await import("sharp");
  const source = sharp(image).rotate();
  const { width, height } = (await source.metadata()).autoOrient;
  const picture = await source
    .resize({
      width: 240,
      height: 360,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 60 })
    .toBuffer();
  return { size: { width, height }, picture };
}

/** What there is to say of a cover, with its picture if there is one. */
type Look = { line: object; shown?: Awaited<ReturnType<typeof preview>> };

/** As many of `looks` as an answer takes, with their pictures numbered. */
function fitting(looks: Look[]) {
  const covers: object[] = [];
  const pictures: Uint8Array[] = [];
  let characters = 0;
  for (const { line, shown } of looks) {
    if (!shown) {
      covers.push(line);
      continue;
    }
    characters += charactersOf(shown.picture);
    if (characters > maxCharacters) break;
    pictures.push(shown.picture);
    covers.push({ ...line, picture: pictures.length, ...shown.size });
  }
  return { covers, pictures };
}

async function lookAtCover(api: Api, bookId: string): Promise<Look> {
  let title: string | undefined;
  try {
    const book = await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
    title = book.title;
    const line = { bookId, title };
    if (!book.coverUrl) return { line };
    const shown = await preview(await coverImage(api, bookId)).catch(() => {
      throw new Refusal("invalid_image", "The cover file is damaged");
    });
    return { line, shown };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { line: { bookId, title, problem: error.message } };
  }
}

export const getCovers = defineTool({
  name: "get_covers",
  description:
    "Shows the covers of books as small pictures, with the size in pixels of the stored ones, which are at most 1200 x 1800. The pictures follow the answer, numbered as under picture; a book without that number has no cover to show. left names the books that no longer fitted: call again with them.",
  input: z.strictObject({
    bookIds: z
      .array(z.uuid())
      .min(1)
      .max(10)
      .describe("The books' ids, from search_library"),
  }),
  writes: false,
  async run({ api }, { bookIds }) {
    const { covers, pictures } = fitting(
      await Promise.all(bookIds.map((id) => lookAtCover(api, id))),
    );
    const left = bookIds.slice(covers.length);
    return new Illustrated(
      { covers, left: left.length ? left : undefined },
      pictures,
    );
  },
});

type Choices = InferResponseType<Api["metadata"]["covers"]["$get"], 200>;

async function lookAtChoice(
  catalogues: Catalogues,
  {
    url,
    source,
    sameEdition,
    publishedYear,
    language,
  }: Choices["items"][number],
): Promise<Look> {
  const line = {
    url,
    source,
    sameEdition,
    publishedYear: publishedYear ?? undefined,
    language: language ?? undefined,
  };
  try {
    const { bytes } = await downloadCover(catalogues, url);
    return { line, shown: await preview(bytes) };
  } catch (error) {
    console.warn(`Cover ${url} not shown: ${error}`);
    return {
      line: {
        ...line,
        problem: "The picture could not be loaded. Trying again may help",
      },
    };
  }
}

function noteOn(
  { items, incomplete, byTitle }: Choices,
  catalogues: Catalogues,
  isbnCount: number,
) {
  const notAsked = notAskedForCovers(catalogues).join(", ");
  const notes = [
    !isbnCount &&
      "The book has no ISBN, so covers can only be searched by title, in Open Library. Once edit_book has added its ISBN, all catalogues are asked",
    byTitle && isbnCount > 0 && "The ISBNs gave no cover",
    byTitle &&
      "These were found by title and author and may be of another edition or another book: compare title and author on the picture, and set one only if the person agrees",
    incomplete &&
      "A catalogue did not answer, so there may be more: try again later",
    !items.length &&
      !incomplete &&
      "No catalogue has a cover for this book. set_cover with from: file takes an image from the computer",
    (byTitle || !items.length) && notAsked && `Not asked: ${notAsked}`,
    isbnCount > maxIsbns &&
      `Only the book's first ${maxIsbns} ISBNs were looked up`,
  ].filter(Boolean);
  return notes.length ? notes.join(". ") : undefined;
}

export const lookUpCovers = defineTool({
  name: "look_up_covers",
  description:
    "Shows the covers that the book catalogues have for a book, as small pictures with their size in pixels, to choose one for set_cover. Changes nothing. First those of the same edition, then those of other editions, which may be in another language or name another title. For a book without an ISBN, or whose ISBN gives none, those found by title and author, which may be of another book. The pictures follow the answer, numbered as under picture. With nextSkip there are more: call again with it as skip.",
  input: z.strictObject({
    bookId,
    skip: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe("nextSkip of the previous answer, for the covers after it"),
  }),
  writes: false,
  async run({ api, ...caller }, { bookId, skip }) {
    const book = await unwrap(api.books[":id"].$get({ param: { id: bookId } }));
    const choices = await unwrap(
      api.metadata.covers.$get({
        query: {
          isbns: book.isbns.slice(0, maxIsbns).join(",") || undefined,
          language: book.language ?? undefined,
          title: book.title,
          author: book.authors[0],
        },
      }),
    );
    const catalogues = caller.catalogues();
    const total = choices.items.length;
    const { covers, pictures } = fitting(
      await Promise.all(
        choices.items
          .slice(skip, skip + maxChoices)
          .map((choice) => lookAtChoice(catalogues, choice)),
      ),
    );
    const seen = skip + covers.length;
    return new Illustrated(
      {
        covers,
        total,
        nextSkip: seen < total ? seen : undefined,
        message: noteOn(choices, catalogues, book.isbns.length),
      },
      pictures,
    );
  },
});
