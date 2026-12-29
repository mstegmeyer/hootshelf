import { z } from "zod";
import { type Api, Refusal, unwrap } from "../api.ts";
import { defineTool, Illustrated } from "../tool.ts";

/** claude.ai takes about 150,000 characters as a tool's answer. */
const maxCharacters = 140_000;

const charactersOf = (picture: Uint8Array) => Math.ceil(picture.length / 3) * 4;

async function coverImage(api: Api, id: string) {
  const res = await api.books[":id"].cover.$get({ param: { id }, query: {} });
  if (!res.ok) await unwrap(Promise.resolve(res));
  return new Uint8Array(await res.arrayBuffer());
}

async function preview(image: Uint8Array) {
  const { default: sharp } = await import("sharp");
  const source = sharp(image);
  const { width, height } = await source.metadata();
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

/** What there is to say of the book's cover, with its picture if it has one. */
async function lookAtCover(
  api: Api,
  bookId: string,
): Promise<{ line: object; shown?: Awaited<ReturnType<typeof preview>> }> {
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
    const covers: object[] = [];
    const pictures: Uint8Array[] = [];
    let characters = 0;
    for (const bookId of bookIds) {
      const { line, shown } = await lookAtCover(api, bookId);
      if (!shown) {
        covers.push(line);
        continue;
      }
      characters += charactersOf(shown.picture);
      if (characters > maxCharacters) break;
      pictures.push(shown.picture);
      covers.push({ ...line, picture: pictures.length, ...shown.size });
    }
    const left = bookIds.slice(covers.length);
    return new Illustrated(
      { covers, left: left.length ? left : undefined },
      pictures,
    );
  },
});
