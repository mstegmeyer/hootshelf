import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { getAudiobook } from "./audiobooks.ts";
import { declineDownload, recordDownload } from "./downloads.ts";
import { bookFile } from "./schema.ts";
import {
  addAudiobooks,
  type Fault,
  localCopy,
  pullInto,
  signInAdmin,
  transport,
} from "./test/fixture.ts";
import {
  askForTrack,
  needsConnection,
  type TrackSource,
  trackSource,
} from "./track-source.ts";

const track = { position: 1, ext: "mp3" };
const file = {
  fileId: "file-1",
  bookId: "book-1",
  format: "audio" as const,
  size: 1000,
};
const signedIn = { server: "https://books.test", token: "secret" };
const onServer: TrackSource = {
  from: "server",
  uri: "https://books.test/api/v1/files/file-1/tracks/1",
  headers: { Authorization: "Bearer secret" },
};
const inFolder = (fileId: string, { position, ext }: typeof track) =>
  `file:///downloads/${fileId}/${position}.${ext}`;

test("a complete copy on the device plays, signed in or not", () => {
  const db = localCopy();
  recordDownload(db, { ...file, how: "auto" });
  const copy = { from: "device", uri: "file:///downloads/file-1/1.mp3" };
  expect(trackSource(db, signedIn, "file-1", track, inFolder)).toEqual(copy);
  expect(
    trackSource(db, { server: null, token: null }, "file-1", track, inFolder),
  ).toEqual(copy);
});

test("an audiobook that is not on the device comes from the server, without the token in its address", () => {
  const source = trackSource(
    localCopy(),
    signedIn,
    "file-1",
    track,
    () => null,
  );
  expect(source).toEqual(onServer);
  expect(source?.uri).not.toContain("secret");
});

test("a download that is not complete does not play, whatever is in the folder", () => {
  expect(trackSource(localCopy(), signedIn, "file-1", track, inFolder)).toEqual(
    onServer,
  );
});

test("a removed download comes from the server", () => {
  const db = localCopy();
  recordDownload(db, { ...file, how: "hand" });
  declineDownload(db, file);
  expect(trackSource(db, signedIn, "file-1", track, inFolder)).toEqual(
    onServer,
  );
});

test("a track missing from the copy comes from the server", () => {
  const db = localCopy();
  recordDownload(db, { ...file, how: "hand" });
  expect(trackSource(db, signedIn, "file-1", track, () => null)).toEqual(
    onServer,
  );
});

test("without a copy and signed out there is no source", () => {
  expect(
    trackSource(
      localCopy(),
      { ...signedIn, token: null },
      "file-1",
      track,
      inFolder,
    ),
  ).toBe(null);
});

test("only an audiobook that is not on the device needs a connection", () => {
  const db = localCopy();
  expect(needsConnection(db, "file-1", false)).toBe(true);
  expect(needsConnection(db, "file-1", true)).toBe(false);
  recordDownload(db, { ...file, how: "auto" });
  expect(needsConnection(db, "file-1", false)).toBe(false);
});

async function askSetup() {
  const app = createTestApp();
  const { admin } = await signInAdmin(app);
  const { only } = await addAudiobooks(app, { admin });
  const db = localCopy();
  await pullInto(db, admin.api);
  const fileId = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, only))
    .get()?.id;
  const audiobook = fileId ? getAudiobook(db, fileId) : null;
  const first = audiobook?.tracks[0];
  if (!fileId || !first) throw new Error("the copy lost an audiobook");
  const net = transport(app);
  const ask = (
    token = admin.token,
    position = first.position,
    timeoutMs?: number,
  ) => {
    const server = "http://server.test";
    const source = trackSource(
      db,
      { server, token },
      fileId,
      { ...first, position },
      () => null,
    );
    if (source?.from !== "server") throw new Error("not from the server");
    return askForTrack(
      { baseUrl: server, token, fetch: net.fetch, timeoutMs },
      source,
    );
  };
  return { net, ask };
}

test("tells an ended session and a missing track from a track that is served", async () => {
  const { ask } = await askSetup();
  expect(await ask()).toBe("served");
  expect(await ask("expired")).toBe("unauthorized");
  expect(await ask(undefined, 99)).toBe("refused");
});

test("whatever may pass counts as unreachable", async () => {
  const { net, ask } = await askSetup();
  const loginPage = new Response("<html>", { status: 200 });
  for (const fault of ["fail", "hang", 503, 429, loginPage] satisfies Fault[]) {
    net.fault = () => fault;
    // Short only where the wait is the fault: a busy computer is slow too.
    const timeoutMs = fault === "hang" ? 50 : undefined;
    expect(await ask(undefined, undefined, timeoutMs)).toBe("unreachable");
  }
});
