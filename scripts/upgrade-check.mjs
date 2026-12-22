// What an update does: the latest release fills a library through its API
// (seed), then this version opens the same data (check).
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [command, server] = process.argv.slice(2);
const stateFile = join(tmpdir(), "hootshelf-upgrade-check.json");
let token;

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, { method = "GET", json, body, headers } = {}) {
  const response = await fetch(new URL(path, server), {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(json && { "content-type": "application/json" }),
      ...headers,
    },
    body: json ? JSON.stringify(json) : body,
  });
  const text = await response.text();
  assert(
    response.ok,
    `${method} ${path} answered ${response.status}: ${text.slice(0, 500)}`,
  );
  return { headers: response.headers, text };
}

async function get(path) {
  return JSON.parse((await request(path)).text);
}

async function send(method, path, json) {
  const { text } = await request(path, { method, json });
  return text ? JSON.parse(text) : undefined;
}

async function waitForServer() {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request("/api/v1/health");
    } catch (error) {
      if (attempt === 30) throw error;
      await sleep(1000);
    }
  }
}

async function upload(path, name) {
  const bytes = source(path);
  const { id } = await send("POST", "/api/v1/uploads");
  await request(
    `/api/v1/uploads/${id}/files?name=${name}&offset=0&total=${bytes.length}`,
    {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: bytes,
    },
  );
  return id;
}

async function seed() {
  const setup = await request("/api/v1/setup", {
    method: "POST",
    json: {
      name: "Admin",
      email: "admin@example.com",
      password: "password123",
    },
  });
  token = setup.headers.get("set-auth-token");

  const book = await send("POST", "/api/v1/books", {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  const cover = new FormData();
  cover.set(
    "file",
    new Blob([source("apps/mobile/assets/icon.png")], { type: "image/png" }),
    "icon.png",
  );
  await request(`/api/v1/books/${book.id}/cover`, {
    method: "PUT",
    body: cover,
  });

  await send("POST", `/api/v1/books/${book.id}/files`, {
    upload: await upload(
      "apps/server/demo/franz-kafka_die-verwandlung.epub",
      "dune.epub",
    ),
  });
  const audioBook = await send("POST", "/api/v1/books", {
    title: "Audio Tale",
    authors: ["Narrator"],
    upload: await upload(
      "apps/server/src/features/audiobooks/fixtures/01 one.mp3",
      "01.mp3",
    ),
  });

  await send("POST", "/api/v1/loans/lent", {
    copyId: book.copies[0].id,
    contact: { name: "Alice" },
    startedOn: "2026-01-10",
  });
  await send("PUT", `/api/v1/reading/books/${book.id}`, {
    status: "reading",
    date: "2026-01-10",
  });
  await send("POST", `/api/v1/reading/books/${book.id}/progress`, {
    date: "2026-01-11",
    page: 42,
    pageCount: 200,
  });

  writeFileSync(
    stateFile,
    JSON.stringify({ token, bookId: book.id, audioBookId: audioBook.id }),
  );
}

async function check() {
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  token = state.token;

  const { text: books } = await request("/api/v1/books");
  for (const title of ["Dune", "Audio Tale"]) {
    assert(
      books.includes(`"title":"${title}"`),
      `The list of books lacks "${title}"`,
    );
  }

  const book = await get(`/api/v1/books/${state.bookId}`);
  const ebook = book.files.find((file) => file.format === "epub");
  assert(book.coverUrl, "Dune has lost its cover");
  assert(ebook?.url, "Dune has lost its e-book");
  await request(book.coverUrl);
  await request(ebook.url);

  const audioBook = await get(`/api/v1/books/${state.audioBookId}`);
  const audio = audioBook.files.find((file) => file.format === "audio");
  assert(audio?.id, "Audio Tale has lost its audiobook");
  const { tracks } = await get(`/api/v1/files/${audio.id}/tracks`);
  assert(tracks[0]?.url, "The audiobook has lost its track");
  await request(tracks[0].url);

  const { text: loans } = await request("/api/v1/loans/lent");
  assert(loans.includes('"Alice"'), "The loan to Alice is gone");
  const { text: reading } = await request(
    `/api/v1/reading/books/${state.bookId}`,
  );
  assert(reading.includes('"page":42'), "The progress at page 42 is gone");
}

const run = { seed, check }[command];
if (!run || !server) {
  console.error("Usage: node scripts/upgrade-check.mjs seed|check <url>");
  process.exit(1);
}
await waitForServer();
await run();
console.log(`Upgrade ${command} passed.`);
