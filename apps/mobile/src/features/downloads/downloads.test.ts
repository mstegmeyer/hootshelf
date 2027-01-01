import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTestApp } from "@hootshelf/server/test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { findDownload, type TransferWay } from "../../data/downloads.ts";
import { download, type LocalDb } from "../../data/schema.ts";
import {
  createSessionStore,
  type SessionStore,
} from "../../data/session-store.ts";
import { sync } from "../../data/sync.ts";
import {
  addAudiobooks,
  localCopy,
  ok,
  pullInto,
  signInAdmin,
} from "../../data/test/fixture.ts";

type Task = {
  job: string;
  url: string;
  destination: string;
  cellular: boolean;
  headers: Record<string, string>;
};

// The files are real ones in a temporary folder, and so are the local copy, the
// session's rules and the server. What the system does is a stand-in.
const phone = vi.hoisted(() => ({
  folder: "",
  db: undefined as unknown as LocalDb,
  session: undefined as unknown as SessionStore<{ id: string }>,
  network: "WIFI",
  /** Holds back the check of a track while it is set. */
  checking: undefined as Promise<void> | undefined,
  /** What goes on without the app, as in `Downloader.swift`: its downloads and what JavaScript noted with each. */
  tasks: [] as Task[],
  notes: new Map<string, string>(),
  /** The downloads that the running app waits for. */
  waiting: new Map<string, (failure: string | null) => void>(),
}));

function finish(job: string, failure: string | null) {
  if (failure !== null) {
    phone.tasks = phone.tasks.filter((task) => task.job !== job);
  }
  const answer = phone.waiting.get(job);
  phone.waiting.delete(job);
  if (answer) phone.notes.delete(job);
  answer?.(failure);
}

const backgroundDownload = {
  addListener: () => ({ remove: () => {} }),
  jobs: () => [...phone.notes].map(([id, meta]) => ({ id, meta })),
  setMeta: (job: string, meta: string) => phone.notes.set(job, meta),
  cancel: (job: string) => {
    finish(job, "cancelled");
    phone.notes.delete(job);
  },
  download: (
    job: string,
    pieces: { url: string; destination: string }[],
    options: Pick<Task, "cellular" | "headers"> & { meta: string },
  ) =>
    new Promise<void>((resolve, reject) => {
      const { cellular, headers, meta } = options;
      phone.notes.set(job, meta);
      phone.waiting.set(job, (failure) =>
        failure === null ? resolve() : reject(new Error(failure)),
      );
      const left = phone.tasks.filter((task) => task.job === job);
      phone.tasks = phone.tasks.filter((task) => task.job !== job);
      for (const { url, destination } of pieces) {
        phone.tasks.push(
          left.find(
            (task) =>
              task.destination === destination && task.cellular === cellular,
          ) ?? { job, url, destination, cellular, headers },
        );
      }
    }),
};

vi.mock("expo", () => ({ requireNativeModule: () => backgroundDownload }));
vi.mock("expo-network", () => ({
  NetworkStateType: { WIFI: "WIFI" },
  getNetworkStateAsync: async () => ({ type: phone.network }),
}));
vi.mock("expo-file-system", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { createHash } = await import("node:crypto");
  const { fileURLToPath, pathToFileURL } = await import("node:url");
  class Entry {
    path: string;
    constructor(...parts: (string | Entry)[]) {
      this.path = path.join(
        ...parts.map((part) => {
          if (part instanceof Entry) return part.path;
          return part.startsWith("file:") ? fileURLToPath(part) : part;
        }),
      );
    }
    get name() {
      return path.basename(this.path);
    }
    get uri() {
      return pathToFileURL(this.path).href;
    }
    get exists() {
      return fs.existsSync(this.path);
    }
    delete() {
      fs.rmSync(this.path, { recursive: true });
    }
  }
  class File extends Entry {
    get size() {
      return fs.statSync(this.path).size;
    }
    async digest() {
      const bytes = fs.readFileSync(this.path);
      await phone.checking;
      return createHash("sha256").update(bytes).digest("hex");
    }
    async text() {
      return fs.readFileSync(this.path, "utf8");
    }
    async write(content: string) {
      fs.writeFileSync(this.path, content);
    }
  }
  class Directory extends Entry {
    create() {
      fs.mkdirSync(this.path, { recursive: true });
    }
    list() {
      return fs
        .readdirSync(this.path, { withFileTypes: true })
        .map((entry) =>
          entry.isDirectory()
            ? new Directory(this, entry.name)
            : new File(this, entry.name),
        );
    }
    rename(name: string) {
      fs.renameSync(this.path, path.join(path.dirname(this.path), name));
    }
  }
  const Paths = {
    get document() {
      return new Directory(phone.folder);
    },
    get cache() {
      return new Directory(phone.folder, "cache");
    },
  };
  return { Directory, File, Paths };
});
vi.mock("./backup", () => ({ excludeFromBackup: () => {} }));
vi.mock("../../local-db.ts", () => ({
  get localDb() {
    return phone.db;
  },
}));
vi.mock("../session/session.ts", () => ({
  getSession: () => phone.session.get(),
  sessionExpired: () => phone.session.expired(),
  onSessionChange: (listener: () => void) => phone.session.subscribe(listener),
}));

let downloads: typeof import("./downloads.ts");
let files: typeof import("./files.ts");
let kept: typeof import("./kept-lines.ts");

/** Starts the app; one that ran before is gone, and what it left with the system goes on. */
async function launch() {
  phone.waiting.clear();
  vi.resetModules();
  downloads = await import("./downloads.ts");
  files = await import("./files.ts");
  kept = await import("./kept-lines.ts");
}

/** Until the app waits for the system, for the network or for a held check. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** An audiobook of two tracks that the signed-in person is reading, unless `reading` is false. */
async function setup({ reading = true } = {}) {
  const app = createTestApp();
  const { admin } = await signInAdmin(app);
  const { api } = admin;
  const { only: bookId } = await addAudiobooks(app, { admin });
  if (reading) {
    await ok(
      api.reading.books[":bookId"].$put({
        param: { bookId },
        json: { status: "reading", date: "2026-11-01" },
      }),
    );
  }
  phone.db = localCopy();
  await pullInto(phone.db, api);
  const server = "http://server.test";
  const user = { id: admin.id };
  phone.session = createSessionStore({
    read: () => JSON.stringify({ server, token: admin.token, user }),
    save: () => {},
    emptyCopy: () => files.clearDownloads(),
  });
  const [file] = (await ok(api.books[":id"].$get({ param: { id: bookId } })))
    .files;
  if (!file) throw new Error("The book has no audiobook");
  const { id: fileId, size } = file;
  const fetched: string[] = [];
  const target = { fileId, bookId, format: "audio" as const, size };

  return {
    fileId,
    fetched,
    onPhone: () => findDownload(phone.db, fileId)?.how ?? null,
    /** What the app does after a refresh, a tap on "Download" or when the player plays from the server. */
    start: async (how: TransferWay) => {
      if (how === "auto") {
        void downloads.downloadAutomatically(user.id);
      } else if (how === "hand") {
        void downloads.startDownload(target);
      } else {
        void downloads.downloadWhileListening(target, false);
      }
      await settled();
    },
    /** What the player does at the next track or Play when it could not fetch before. */
    listenAgain: () => downloads.downloadWhileListening(target, true),
    switchMobileData: async (allowed: boolean) => {
      downloads.setMobileData(allowed);
      await settled();
    },
    /** The system fetches tracks over the network there is, all it may or `count` of them. */
    arrive: async (count = 10) => {
      for (let left = count; left > 0; left--) {
        const task = phone.tasks.find(
          ({ cellular }) => cellular || phone.network === "WIFI",
        );
        if (!task) return;
        const { url, headers, job, destination } = task;
        const answer = await app.app.request(url, { headers });
        phone.tasks = phone.tasks.filter((other) => other !== task);
        if (answer.ok) {
          fetched.push(url.slice(-1));
          const path = fileURLToPath(destination);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, await answer.bytes());
          if (!phone.tasks.some((other) => other.job === job)) {
            finish(job, null);
          }
        } else {
          finish(job, `status ${answer.status}`);
        }
        await settled();
      }
    },
    /** The server's answers reach the app, and it knows what the server can do. */
    connect: async () => {
      const fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
        app.app.request(new Request(input, init));
      vi.stubGlobal("fetch", fetch);
      await sync(phone.db, {
        baseUrl: server,
        token: admin.token,
        userId: admin.id,
      });
    },
    disconnect: () =>
      vi.stubGlobal("fetch", () => Promise.reject(new Error("offline"))),
    transcribe: async (from: number, to: number) => {
      const { transcript } = api.files[":fileId"];
      const param = { fileId };
      const { createdAt } = await ok(transcript.$get({ param }));
      const lines = [{ start: from, end: to, text: `from ${from}` }];
      await ok(
        transcript.lines.$post({ param, json: { createdAt, from, to, lines } }),
      );
    },
    removeTranscript: () =>
      api.files[":fileId"].transcript.$delete({ param: { fileId } }),
    keptTexts: async () =>
      (await kept.keptLines(fileId))?.lines.map((line) => line.text),
    endSession: () => api.session.$delete(),
    signIn: async () => {
      const { token } = await app.signIn("admin@example.com", "password123");
      phone.session.signedIn(server, token ?? "", user);
      await settled();
    },
  };
}

beforeEach(async () => {
  phone.folder = mkdtempSync(join(tmpdir(), "hootshelf-phone-"));
  phone.network = "WIFI";
  phone.checking = undefined;
  phone.tasks = [];
  phone.notes.clear();
  await launch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(phone.folder, { recursive: true, force: true });
});

test("an automatic download stops on mobile data once that is switched off, and goes on by itself on Wi-Fi", async () => {
  const h = await setup();
  await h.switchMobileData(true);
  phone.network = "CELLULAR";
  await h.start("auto");
  await h.arrive(1);

  await h.switchMobileData(false);
  await h.arrive();
  expect(h.fetched).toEqual(["0"]);

  phone.network = "WIFI";
  await h.arrive();
  expect(h.fetched).toEqual(["0", "1"]);
  expect(h.onPhone()).toBe("auto");
});

test.each([
  ["auto", "auto"],
  ["listen", "hand"],
] as const)(
  "a download (%s) waiting for Wi-Fi goes on once mobile data is switched on",
  async (how, kept) => {
    const h = await setup();
    await h.start(how);
    await h.arrive(1);
    phone.network = "CELLULAR";
    await h.arrive();
    expect(h.fetched).toEqual(["0"]);

    await h.switchMobileData(true);
    await h.arrive();
    expect(h.fetched).toEqual(["0", "1"]);
    expect(h.onPhone()).toBe(kept);
  },
);

test("a book that waited for Wi-Fi to start downloading starts once mobile data is switched on", async () => {
  const h = await setup();
  phone.network = "CELLULAR";
  await h.start("auto");
  expect(phone.tasks).toEqual([]);

  await h.switchMobileData(true);
  await h.arrive();
  expect(h.onPhone()).toBe("auto");
});

test.each(["auto", "listen"] as const)(
  "Download by hand goes on over mobile data where a download (%s) waits for Wi-Fi",
  async (how) => {
    const h = await setup();
    await h.start(how);
    await h.arrive(1);
    phone.network = "CELLULAR";

    await h.start("hand");
    await h.arrive();
    expect(h.fetched).toEqual(["0", "1"]);
    expect(h.onPhone()).toBe("hand");
  },
);

test("the switch for mobile data leaves a download by hand alone", async () => {
  const h = await setup();
  await h.start("hand");
  const { tasks } = phone;
  await h.switchMobileData(true);
  await h.switchMobileData(false);
  expect(phone.tasks).toBe(tasks);
});

test.each(["auto", "hand"] as const)(
  "a download (%s) left from an earlier session goes on in the new one",
  async (how) => {
    const h = await setup();
    await h.start(how);
    await h.arrive(1);
    await launch();
    await h.endSession();
    await h.signIn();

    await h.start("auto");
    await h.arrive();
    expect(phone.session.get().token).not.toBeNull();
    expect(h.fetched).toEqual(["0", "1"]);
    expect(h.onPhone()).toBe(how);
  },
);

test("a download whose session ends signs out, and goes on after signing in again", async () => {
  const h = await setup();
  await h.start("hand");
  await h.arrive(1);
  await h.endSession();
  await h.arrive();
  expect(phone.session.get().token).toBeNull();

  await h.signIn();
  await h.arrive();
  expect(h.fetched).toEqual(["0", "1"]);
  expect(h.onPhone()).toBe("hand");
});

test("a download waiting for its session does not go on for someone else", async () => {
  const h = await setup();
  await h.start("hand");
  await h.endSession();
  await h.arrive();

  phone.session.signedIn("http://server.test", "token", { id: "someone else" });
  await settled();
  expect(phone.tasks).toEqual([]);
});

test("cancelling while the tracks of an earlier launch are checked stops the download for good", async () => {
  const h = await setup();
  await h.start("hand");
  await h.arrive(1);
  await launch();
  const check = Promise.withResolvers<void>();
  phone.checking = check.promise;
  await h.start("auto");

  files.cancelDownload(h.fileId);
  check.resolve();
  await settled();
  await h.start("auto");
  await h.arrive();
  expect(h.fetched).toEqual(["0"]);
  expect(h.onPhone()).toBe("declined");
});

test("cancelling while the arrived tracks are checked stops the download for good", async () => {
  const h = await setup();
  await h.start("hand");
  const check = Promise.withResolvers<void>();
  phone.checking = check.promise;
  await h.arrive();

  files.cancelDownload(h.fileId);
  check.resolve();
  await settled();
  expect(h.onPhone()).toBe("declined");
});

test("cancelling right after the switch for mobile data stops the download for good", async () => {
  const h = await setup();
  await h.start("auto");
  downloads.setMobileData(true);
  files.cancelDownload(h.fileId);
  await settled();
  expect(phone.tasks).toEqual([]);
  expect(h.onPhone()).toBe("declined");
});

test("listening fetches the audiobook along, also one whose download was removed by hand", async () => {
  const h = await setup();
  await h.start("hand");
  await h.arrive();
  files.removeDownload(h.fileId);
  await h.start("auto");
  expect(phone.tasks).toEqual([]);

  await h.start("listen");
  await h.arrive();
  expect(h.onPhone()).toBe("hand");
});

test("a copy fetched by listening stays, also when the book is not being read", async () => {
  const h = await setup({ reading: false });
  await h.start("listen");
  await h.arrive();
  await h.start("auto");
  expect(h.onPhone()).toBe("hand");
  expect(files.downloadedFileUri(h.fileId)).not.toBeNull();
});

test("listening makes an automatic download under way one that stays", async () => {
  const h = await setup();
  await h.start("auto");
  const { tasks } = phone;
  await h.start("listen");
  expect(phone.tasks).toBe(tasks);
  await h.arrive();
  expect(h.onPhone()).toBe("hand");
});

test("a download by listening waits when Wi-Fi goes, also after a new launch", async () => {
  const h = await setup({ reading: false });
  await h.start("listen");
  await h.arrive(1);
  phone.network = "CELLULAR";
  await h.arrive();
  await launch();
  await h.start("auto");
  await h.arrive();
  expect(h.fetched).toEqual(["0"]);

  phone.network = "WIFI";
  await h.arrive();
  expect(h.fetched).toEqual(["0", "1"]);
  expect(h.onPhone()).toBe("hand");
});

test("listening without Wi-Fi fetches nothing, and says so for another try", async () => {
  const h = await setup({ reading: false });
  phone.network = "CELLULAR";
  expect(await h.listenAgain()).toBe(false);
  expect(phone.tasks).toEqual([]);

  phone.network = "WIFI";
  const done = h.listenAgain();
  await settled();
  await h.arrive();
  expect(await done).toBe(true);
  expect(h.onPhone()).toBe("hand");
});

test("another try leaves a download alone that was cancelled since", async () => {
  const h = await setup();
  phone.network = "CELLULAR";
  await h.start("listen");
  phone.network = "WIFI";
  await h.start("auto");
  files.cancelDownload(h.fileId);

  expect(await h.listenAgain()).toBe(true);
  expect(phone.tasks).toEqual([]);
  expect(h.onPhone()).toBe("declined");
});

test("listening fetches the audiobook on mobile data where that is allowed", async () => {
  const h = await setup();
  await h.switchMobileData(true);
  phone.network = "CELLULAR";
  await h.start("listen");
  await h.arrive();
  expect(h.onPhone()).toBe("hand");
});

test("an open audiobook gets its first download, and keeps that copy", async () => {
  const h = await setup();
  const release = files.holdFile(h.fileId);
  await h.start("auto");
  await h.arrive();
  expect(h.onPhone()).toBe("auto");

  await h.start("hand");
  await h.arrive();
  expect(h.onPhone()).toBe("auto");
  release();
  await h.start("hand");
  await h.arrive();
  expect(h.onPhone()).toBe("hand");
});

test("a downloaded audiobook brings its lines, which stay without a connection and go with it", async () => {
  const h = await setup();
  await h.connect();
  await h.transcribe(0, 1000);
  await h.start("hand");
  await h.arrive();
  await vi.waitFor(async () => expect(await h.keptTexts()).toEqual(["from 0"]));

  h.disconnect();
  await launch();
  await kept.keepLinesOfDownloads();
  expect(await h.keptTexts()).toEqual(["from 0"]);

  files.removeDownload(h.fileId);
  expect(await h.keptTexts()).toBeUndefined();
});

test("a transcript made or removed after the download arrives with the next launch", async () => {
  const h = await setup();
  await h.connect();
  await h.start("hand");
  await h.arrive();
  await settled();
  expect(await h.keptTexts()).toBeUndefined();

  await h.transcribe(0, 1000);
  await launch();
  await kept.keepLinesOfDownloads();
  expect(await h.keptTexts()).toEqual(["from 0"]);

  await h.transcribe(1000, 1500);
  await launch();
  await kept.keepLinesOfDownloads();
  expect(await h.keptTexts()).toEqual(["from 0", "from 1000"]);

  await h.removeTranscript();
  await launch();
  await kept.keepLinesOfDownloads();
  expect(await h.keptTexts()).toBeUndefined();
});

test("a lost connection is tried again without a new launch", async () => {
  const h = await setup();
  await h.connect();
  await h.transcribe(0, 1000);
  h.disconnect();
  await h.start("hand");
  await h.arrive();
  await settled();
  expect(await h.keptTexts()).toBeUndefined();

  await h.connect();
  await kept.keepLinesOfDownloads();
  expect(await h.keptTexts()).toEqual(["from 0"]);
});

test("lines of the audiobook that replaced the one on the phone are not kept with it", async () => {
  const h = await setup();
  await h.connect();
  await h.transcribe(0, 1000);
  await h.start("hand");
  await h.arrive();
  await vi.waitFor(async () => expect(await h.keptTexts()).toEqual(["from 0"]));

  // The copy on the phone is now of other audio than the server has.
  phone.db.update(download).set({ sha256: "older" }).run();
  expect(await h.keptTexts()).toBeUndefined();
  expect(await kept.lookForLines(h.fileId, null)).toBe("same");
  expect(await h.keptTexts()).toBeUndefined();
});

test("signing out deletes the e-book that was shared without being downloaded", async () => {
  await setup();
  const shared = join(phone.folder, "cache", "downloads");
  mkdirSync(shared, { recursive: true });
  writeFileSync(join(shared, "Dune.epub"), "Dune");

  files.clearDownloads();

  expect(existsSync(shared)).toBe(false);
});

test("a removal that waits leaves the copy until it is carried out", async () => {
  const h = await setup();
  await h.start("hand");
  await h.arrive();
  const remove = files.removeLater(h.fileId);
  expect(files.downloadedFileUri(h.fileId)).not.toBeNull();

  remove();
  expect(h.onPhone()).toBe("declined");
  expect(files.downloadedFileUri(h.fileId)).toBeNull();
});

test("a removal that waits also takes what arrives by itself meanwhile", async () => {
  const h = await setup();
  await h.start("auto");
  const remove = files.removeLater(h.fileId);
  await h.arrive();
  expect(h.onPhone()).toBe("auto");
  remove();
  expect(h.onPhone()).toBe("declined");
});

test("a removal that waits is off once the file is opened, or downloaded by hand", async () => {
  const h = await setup();
  await h.start("hand");
  await h.arrive();
  const opened = files.removeLater(h.fileId);
  files.holdFile(h.fileId)();
  opened();
  expect(h.onPhone()).toBe("hand");

  const replaced = files.removeLater(h.fileId);
  files.removeDownload(h.fileId);
  await h.start("hand");
  await h.arrive();
  replaced();
  expect(h.onPhone()).toBe("hand");
});
