import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

// Seeding helpers for the catalogue: they call the API as the signed-in user
// of `page` (see `setupAdmin` in fixtures.ts).

export type SeededLocation = { id: string; name: string; path: string[] };
export type SeededBook = {
  id: string;
  title: string;
  copies: { id: string }[];
};

export async function createLocation(
  page: Page,
  name: string,
  parentId?: string,
): Promise<SeededLocation> {
  const res = await page.request.post("/api/v1/locations", {
    data: { name, parentId },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Creates a book; pass `copy` (even `{}`) to put a copy in the library. */
export async function createBook(
  page: Page,
  book: {
    title: string;
    authors?: string[];
    isbns?: string[];
    pageCount?: number;
    duration?: number;
    publishedYear?: number;
    language?: string;
    description?: string;
    copy?: {
      locationId?: string;
      format?: "paperback" | "hardcover" | "other";
    };
  },
): Promise<SeededBook> {
  const res = await page.request.post("/api/v1/books", { data: book });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Adds a copy and returns the book with all its copies. */
export async function createCopy(
  page: Page,
  bookId: string,
  copy: {
    locationId?: string;
    format?: "paperback" | "hardcover" | "other";
  } = {},
): Promise<SeededBook> {
  const res = await page.request.post(`/api/v1/books/${bookId}/copies`, {
    data: copy,
  });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Adds an e-book file to a book and returns the book with its files. */
export async function addFile(
  page: Page,
  bookId: string,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<SeededBook & { files: { id: string; path: string }[] }> {
  const res = await page.request.post(`/api/v1/books/${bookId}/files`, {
    multipart: { file },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

export const audiobookFixtures = join(
  import.meta.dirname,
  "../apps/server/src/features/audiobooks/fixtures",
);

/**
 * Copies fixture files into `_import/<name>/` of the audiobook folder without
 * touching the API. Returns the id the import list gives the entry.
 */
export async function placeInImport(
  audiobookDir: string,
  name: string,
  files: string[],
) {
  const folder = join(audiobookDir, "_import", name);
  await mkdir(folder, { recursive: true });
  for (const file of files) {
    await copyFile(join(audiobookFixtures, file), join(folder, file));
  }
  return `import.${Buffer.from(name).toString("base64url")}`;
}

/** Places an audiobook in the import folder and adds it as a book. */
export async function importAudiobook(
  page: Page,
  audiobookDir: string,
  name: string,
  files: string[],
  extra: { attachTo?: string } = {},
): Promise<SeededBook> {
  const id = await placeInImport(audiobookDir, name, files);
  const staged = await page.request.get(`/api/v1/audiobooks/staged/${id}`);
  expect(staged.status()).toBe(200);
  const { candidate } = await staged.json();
  const res = await page.request.post("/api/v1/books", {
    data: {
      ...candidate,
      publishedYear: candidate.publishedYear ?? undefined,
      upload: id,
      ...extra,
    },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Starts an upload as the app does and sends only the first of the files. */
export async function startAudiobookUpload(
  page: Page,
  audiobookDir: string,
  files: string[],
) {
  const created = await page.request.post("/api/v1/audiobooks/uploads");
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  const [first] = files;
  const bytes = await readFile(join(audiobookFixtures, first ?? ""));
  const sent = await page.request.put(
    `/api/v1/audiobooks/uploads/${id}/files?name=${encodeURIComponent(first ?? "")}&offset=0&total=${bytes.length}`,
    { data: bytes, headers: { "content-type": "application/octet-stream" } },
  );
  expect(sent.status()).toBe(200);
  return id;
}

/** The size of a fixture, for the fingerprint the app remembers. */
export async function fixtureSize(name: string) {
  return (await stat(join(audiobookFixtures, name))).size;
}
