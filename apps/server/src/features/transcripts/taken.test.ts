import {
  appendFileSync,
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { readWebVtt, writeWebVtt } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { importEntry, readStaged } from "../audiobooks/staged.ts";
import { storeAudiobook } from "../audiobooks/store.ts";

beforeEach(() => {
  // The bulk import asks the catalogues for what the files leave out.
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const vtt = (text: string, start = 500) =>
  writeWebVtt([{ start, end: start + 400, text }]);

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "../audiobooks/fixtures", name));

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const at = (path: string) => join(app.audiobookDir, path);
  const inImport = (name: string, to: string) =>
    copyFixture(name, at(`_import/${to}`));
  const write = (to: string, text: string) =>
    writeFileSync(at(`_import/${to}`), text);

  const add = async (title: string, upload: string) => {
    const { status, body } = await call("/books", "POST", {
      title,
      authors: ["Ada Author"],
      upload,
    });
    expect(status).toBe(201);
    return { bookId: body.id as string, fileId: body.files[0].id as string };
  };
  const addImport = async (title: string, name = title) =>
    add(title, await app.startUpload(token, { import: name }));
  const upload = (files: [name: string, content: string | Uint8Array][]) =>
    app.upload(
      token,
      files.map(([name, content]) => ({
        name,
        bytes: Buffer.from(content),
      })),
    );

  /** The text of the transcript, or null. */
  const lines = async (fileId: string) => {
    const res = await app.request(`/api/v1/files/${fileId}/transcript.vtt`, {
      token,
    });
    return res.ok ? readWebVtt(await res.text()) : null;
  };
  const texts = async (fileId: string) =>
    (await lines(fileId))?.map(({ text }) => text) ?? null;

  /** Every file and folder of the library and the import folder. */
  const tree = (folder = app.audiobookDir) =>
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .map((entry) => {
        const path = relative(folder, join(entry.parentPath, entry.name));
        return entry.isDirectory() ? `${path}/` : path;
      })
      .filter((path) => !/^_(uploads\/.*|import\/)$/.test(path))
      .sort();

  /** Two MP3s with a VTT file each in `_import/<folder>`. */
  const twoWithVtt = (folder = "Two Files") => {
    inImport("01 one.mp3", `${folder}/01 one.mp3`);
    inImport("02 two.mp3", `${folder}/02 two.mp3`);
    write(`${folder}/01 one.vtt`, vtt("lag tiefer"));
    write(`${folder}/02 two.vtt`, vtt("der zweite Berg"));
  };

  return {
    ...app,
    token,
    call,
    at,
    inImport,
    write,
    add,
    addImport,
    upload,
    lines,
    texts,
    tree,
    twoWithVtt,
  };
}

type App = Awaited<ReturnType<typeof setup>>;

const taken = [
  "Author, Ada/",
  "Author, Ada/Two Files/",
  "Author, Ada/Two Files/01 - One.mp3",
  "Author, Ada/Two Files/01 - One.vtt",
  "Author, Ada/Two Files/02 - Two.mp3",
  "Author, Ada/Two Files/02 - Two.vtt",
];
const single = ["Author, Ada/", "Author, Ada/Dune.m4b", "Author, Ada/Dune.vtt"];
const library = (app: App) =>
  app.tree().filter((path) => !path.startsWith("_"));

describe("a transcript that comes with an audiobook", () => {
  it.each([
    [
      "the import folder",
      async (app: App) => {
        app.twoWithVtt();
        return app.addImport("Two Files");
      },
    ],
    [
      "an upload",
      async (app: App) =>
        app.add(
          "Two Files",
          await app.upload([
            ["01 one.mp3", fixture("01 one.mp3")],
            ["02 two.mp3", fixture("02 two.mp3")],
            ["01 one.vtt", vtt("lag tiefer")],
            ["02 two.vtt", vtt("der zweite Berg")],
          ]),
        ),
    ],
  ])("is there at once from %s", async (_, add) => {
    const app = await setup();

    const { fileId } = await add(app);

    expect(await app.texts(fileId)).toEqual(["lag tiefer", "der zweite Berg"]);
    const found = await app.call("/transcripts/search?q=zweite+Berg");
    expect(found.body.items).toMatchObject([{ fileId }]);
    const state = await app.call(`/files/${fileId}/transcript`);
    expect(state.body.transcript.hasCopies).toBe(true);
    expect(library(app)).toEqual(taken);
    expect(existsSync(app.at("_import/Two Files"))).toBe(false);
  });

  it.each([
    ["one is missing", null],
    ["one is no WebVTT", "not webvtt"],
    ["they are over 10 MB", `${vtt("x")}\n${" ".repeat(10 * 1024 * 1024)}`],
  ])("is left out when %s", async (_, second) => {
    const app = await setup();
    app.inImport("01 one.mp3", "Two Files/01 one.mp3");
    app.inImport("02 two.mp3", "Two Files/02 two.mp3");
    app.write("Two Files/01 one.vtt", vtt("lag tiefer"));
    if (second !== null) app.write("Two Files/02 two.vtt", second);

    const { fileId } = await app.addImport("Two Files");

    expect(await app.texts(fileId)).toBeNull();
    // As files of other names do: beside the tracks, under their old names.
    expect(library(app)).toEqual(
      [
        "Author, Ada/",
        "Author, Ada/Two Files/",
        "Author, Ada/Two Files/01 - One.mp3",
        "Author, Ada/Two Files/01 one.vtt",
        "Author, Ada/Two Files/02 - Two.mp3",
        ...(second === null ? [] : ["Author, Ada/Two Files/02 two.vtt"]),
      ].sort(),
    );
  });

  // WebVTT is UTF-8; decoded anyway, every umlaut would be lost with the file.
  it("is left out when a file is no UTF-8, which stays as it is", async () => {
    const app = await setup();
    const latin1 = Buffer.from(
      vtt("Gr\u00fc\u00dfe, sch\u00f6ner B\u00e4r"),
      "latin1",
    );
    app.inImport("book.m4b", "Dune/Dune.m4b");
    writeFileSync(app.at("_import/Dune/Dune.vtt"), latin1);

    const { fileId } = await app.addImport("Dune");

    expect(await app.texts(fileId)).toBeNull();
    expect(readFileSync(app.at("Author, Ada/Dune/Dune.vtt"))).toEqual(latin1);
  });

  it("is taken from a file with a byte order mark", async () => {
    const app = await setup();
    app.inImport("book.m4b", "Dune.m4b");
    app.write("Dune.vtt", `\ufeff${vtt("Gr\u00fc\u00dfe")}`);

    const { fileId } = await app.addImport("Dune", "Dune.m4b");

    expect(await app.texts(fileId)).toEqual(["Gr\u00fc\u00dfe"]);
  });

  it("is left out when the cues of a file cannot be read", async () => {
    const app = await setup();
    app.twoWithVtt();
    const srt = "WEBVTT\n\n00:00:00,500 --> 00:00:00,900\nzwei\n";
    app.write("Two Files/02 two.vtt", srt);

    const { fileId } = await app.addImport("Two Files");

    expect(await app.texts(fileId)).toBeNull();
    expect(
      readFileSync(app.at("Author, Ada/Two Files/02 two.vtt"), "utf8"),
    ).toBe(srt);
  });

  it.each([
    ["no cue", "WEBVTT\n"],
    ["a cue without text", "WEBVTT\n\n00:00.000 --> 00:00.900\n\n"],
  ])("is taken with %s for a track without speech", async (_, silent) => {
    const app = await setup();
    app.twoWithVtt();
    app.write("Two Files/02 two.vtt", silent);

    const { fileId } = await app.addImport("Two Files");

    expect(await app.texts(fileId)).toEqual(["lag tiefer"]);
  });

  it.each([
    [
      "a folder in the import folder",
      async (app: App) => {
        app.inImport("book.m4b", "Dune/Dune.m4b");
        app.write("Dune/Dune.vtt", vtt("lag tiefer"));
        return app.addImport("Dune");
      },
    ],
    [
      "a file in the import folder",
      async (app: App) => {
        app.inImport("book.m4b", "Dune.m4b");
        app.write("Dune.vtt", vtt("lag tiefer"));
        return app.addImport("Dune", "Dune.m4b");
      },
    ],
    [
      "an upload",
      async (app: App) =>
        app.add(
          "Dune",
          await app.upload([
            ["Dune.m4b", fixture("book.m4b")],
            ["Dune.vtt", vtt("lag tiefer")],
          ]),
        ),
    ],
  ])("gives a single file no folder, from %s", async (_, add) => {
    const app = await setup();

    const { fileId } = await add(app);

    expect(await app.texts(fileId)).toEqual(["lag tiefer"]);
    expect(library(app)).toEqual(single);
    expect(app.tree().filter((path) => path.startsWith("_import/"))).toEqual(
      [],
    );
  });

  it("tells discs with the same file names apart", async () => {
    const app = await setup();
    app.inImport("01 one.mp3", "Set/CD1/01.mp3");
    app.inImport("02 two.mp3", "Set/CD2/01.mp3");
    app.write("Set/CD1/01.vtt", vtt("first disc"));
    app.write("Set/CD2/01.vtt", vtt("second disc"));

    const { fileId } = await app.addImport("Set");

    const state = await app.call(`/files/${fileId}/transcript`);
    const [first] = state.body.tracks;
    expect(await app.lines(fileId)).toMatchObject([
      { start: 500, text: "first disc" },
      { start: first.duration + 500, text: "second disc" },
    ]);
  });

  it("is also taken from `01.mp3.vtt`", async () => {
    const app = await setup();
    app.inImport("book.m4b", "Dune/Dune.m4b");
    app.write("Dune/dune.m4b.VTT", vtt("lag tiefer"));

    const { fileId } = await app.addImport("Dune");

    expect(await app.texts(fileId)).toEqual(["lag tiefer"]);
    expect(library(app)).toEqual(single);
  });

  it("replaces the old transcript with the audiobook", async () => {
    const app = await setup();
    app.twoWithVtt();
    const { bookId, fileId } = await app.addImport("Two Files");
    app.inImport("book.m4b", "New.m4b");
    app.write("New.vtt", vtt("new line"));

    const res = await app.call(`/books/${bookId}/files`, "POST", {
      upload: await app.startUpload(app.token, { import: "New.m4b" }),
      replace: true,
    });

    expect(res.status).toBe(201);
    expect(await app.texts(fileId)).toEqual(["new line"]);
    expect(library(app)).toEqual([
      "Author, Ada/",
      "Author, Ada/Two Files.m4b",
      "Author, Ada/Two Files.vtt",
    ]);
  });

  it("keeps a source file that was changed since it was read", async () => {
    const app = await setup();
    app.inImport("book.m4b", "Dune.m4b");
    app.write("Dune.vtt", vtt("lag tiefer"));
    const staged = await readStaged(
      app.db,
      await importEntry(app.paths, "Dune.m4b"),
    );
    const created = await app.call("/books", "POST", {
      title: "Dune",
      copy: {},
    });
    const userId = app.db.select({ id: user.id }).from(user).get()?.id ?? "";
    appendFileSync(app.at("_import/Dune.vtt"), "\nedited");

    await storeAudiobook(
      app.db,
      app.paths,
      app.clock,
      userId,
      created.body.id,
      staged,
    );

    expect(app.tree()).toContain("_import/Dune.vtt");
  });

  it("comes along when the library's folders are imported again", async () => {
    const app = await setup();
    const addSingle = async (title: string, name: string) => {
      app.inImport(name, `${title}.m4b`);
      app.write(`${title}.vtt`, vtt(`line of ${title}`));
      return app.addImport(title, `${title}.m4b`);
    };
    const added = [
      await addSingle("Dune", "book.m4b"),
      await addSingle("Emma", "cover.m4b"),
    ];
    app.twoWithVtt();
    added.push(await app.addImport("Two Files"));
    const before = await Promise.all(added.map((it) => app.lines(it.fileId)));

    const other = await setup();
    cpSync(app.at("Author, Ada"), other.at("_import/Author, Ada"), {
      recursive: true,
    });
    const route = "/uploads/import-audiobooks";
    const { items } = (await other.call(route)).body;
    const { results } = (
      await other.call(route, "POST", {
        items: items.map(({ key, files, size }: Record<string, unknown>) => ({
          key,
          files,
          size,
          action: "new",
        })),
      })
    ).body;

    const after = [];
    for (const { bookId, error } of results) {
      expect(error).toBeNull();
      const { files } = (await other.call(`/books/${bookId}`)).body;
      after.push(await other.lines(files[0].id));
    }
    expect(after).toHaveLength(3);
    expect(after).toEqual(expect.arrayContaining(before));
  });
});
