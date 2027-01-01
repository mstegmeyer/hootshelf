import { copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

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

/**
 * Creates a book with its one first ownership: `copy` (even `{}`) puts a copy
 * in the library, `wantToRead` puts it on the reading list and `borrowedFrom`
 * records a borrowed loan from `borrowedOn`.
 */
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
    wantToRead?: boolean;
    seriesName?: string;
    seriesPosition?: number;
    borrowedFrom?: { name: string } | { id: string };
    borrowedOn?: string;
    borrowedDueOn?: string;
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

/** Starts an upload and returns its id. */
async function startUpload(page: Page, from: { import?: string } = {}) {
  const res = await page.request.post("/api/v1/uploads", { data: from });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** Sends a whole file as one piece of the upload. */
async function sendPiece(page: Page, id: string, name: string, bytes: Buffer) {
  const query = new URLSearchParams({
    name,
    offset: "0",
    total: String(bytes.length),
  });
  const res = await page.request.put(`/api/v1/uploads/${id}/files?${query}`, {
    data: bytes,
    headers: { "content-type": "application/octet-stream" },
  });
  expect(res.status()).toBe(200);
}

/** Adds an e-book file to a book, in place of one it has, and returns the book with its files. */
export async function addFile(
  page: Page,
  bookId: string,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<SeededBook & { files: { id: string; path: string }[] }> {
  const upload = await startUpload(page);
  await sendPiece(page, upload, file.name, file.buffer);
  const res = await page.request.post(`/api/v1/books/${bookId}/files`, {
    data: { upload, replace: true },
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
 * touching the API.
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
}

/** Places an audiobook in the import folder and adds it as a book, or attaches it to one. */
export async function importAudiobook(
  page: Page,
  audiobookDir: string,
  name: string,
  files: string[],
  extra: { attachTo?: string } = {},
): Promise<SeededBook & { files: { id: string }[] }> {
  await placeInImport(audiobookDir, name, files);
  const id = await startUpload(page, { import: name });
  if (extra.attachTo) {
    const res = await page.request.post(
      `/api/v1/books/${extra.attachTo}/files`,
      {
        data: { upload: id },
      },
    );
    expect(res.status()).toBe(201);
    return res.json();
  }
  const staged = await page.request.get(`/api/v1/uploads/${id}`);
  expect(staged.status()).toBe(200);
  const { matches: _, ...candidate } = (await staged.json()).contents.candidate;
  const res = await page.request.post("/api/v1/books", {
    data: {
      ...candidate,
      publishedYear: candidate.publishedYear ?? undefined,
      upload: id,
    },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

/** Starts an upload as the app does and sends only the first of the files. */
export async function startAudiobookUpload(page: Page, files: string[]) {
  const id = await startUpload(page);
  const [first = ""] = files;
  await sendPiece(
    page,
    id,
    first,
    await readFile(join(audiobookFixtures, first)),
  );
  return id;
}

/** The size of a fixture, for the fingerprint the app remembers. */
export async function fixtureSize(name: string) {
  return (await stat(join(audiobookFixtures, name))).size;
}

/** The address of the catalogue's cover whose preview has this `src`. */
export const coverBehind = (src: string | null) =>
  new URL(src ?? "", "http://localhost").searchParams
    .get("url")
    ?.replace(/-M\.jpg$/, "-L.jpg");

/** Gives the book a plain cover of this colour. */
export async function saveCover(
  page: Page,
  bookId: string,
  background: string,
) {
  const buffer = await sharp({
    create: { width: 40, height: 60, channels: 3, background },
  })
    .png()
    .toBuffer();
  const saved = await page.request.put(`/api/v1/books/${bookId}/cover`, {
    multipart: { file: { name: "cover.png", mimeType: "image/png", buffer } },
  });
  expect(saved.ok()).toBe(true);
}
