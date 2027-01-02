import { actionTimes, toIsoDate } from "@hootshelf/core";
import { createTestApp } from "@hootshelf/server/test";
import {
  notifyManager,
  QueryClient,
  QueryObserver,
} from "@tanstack/react-query";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { listGenres } from "../../data/genres.ts";
import type { ReadingStatus } from "../../data/queue-types.ts";
import type { LocalDb } from "../../data/schema.ts";
import {
  type Fault,
  localCopy,
  queueHousehold,
} from "../../data/test/fixture.ts";
import type { Snack } from "../shell/snackbar.tsx";
import type { HoldOptions } from "./held.ts";

// Everything native is a stub; the session, the queue, the phone's copy, its
// refreshes and the server are real.
const phone = vi.hoisted(() => ({
  db: undefined as unknown as LocalDb,
  currentState: "active",
  appState: new Set<(state: string) => void>(),
  shown: [] as Snack[],
  closeSnackbar: vi.fn(),
  felt: [] as string[],
  isScreenReaderOn: false,
}));

vi.mock("react-native", () => ({
  Alert: {},
  AppState: {
    get currentState() {
      return phone.currentState;
    },
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.appState.add(listener);
      return { remove: () => phone.appState.delete(listener) };
    },
  },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("expo-file-system", () => ({}));
vi.mock("expo-network", () => ({}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItem: () => null,
  setItem: () => {},
}));
vi.mock("../../local-db.ts", () => ({
  databaseIsNew: false,
  get localDb() {
    return phone.db;
  },
}));
vi.mock("../books/thumbnails.ts", () => ({
  clearThumbnails: () => {},
  downloadThumbnails: () => {},
}));
vi.mock("../downloads/downloads.ts", () => ({
  downloadAutomatically: () => {},
}));
vi.mock("../downloads/files.ts", () => ({ clearDownloads: () => {} }));
vi.mock("../downloads/kept-lines.ts", () => ({
  keepLinesOfDownloads: () => {},
}));
vi.mock("../loans/reminders.ts", () => ({ cancelLoanReminders: () => {} }));
vi.mock("../marks/export-marks.ts", () => ({ clearExports: () => {} }));
vi.mock("../shell/feel.ts", () => ({
  feel: (what: string) => phone.felt.push(what),
}));
vi.mock("../shell/screen-reader.ts", () => ({
  isScreenReaderOn: () => phone.isScreenReaderOn,
}));
vi.mock("../shell/snackbar.tsx", () => ({
  showSnackbar: (snack: Snack) => {
    phone.shown.push(snack);
    return phone.closeSnackbar;
  },
}));

const address = "http://server.test";

// The first import of a module transforms it, which on a busy computer takes
// much of the first test's time limit.
beforeAll(async () => {
  phone.db = localCopy();
  await import("./held.ts");
  await import("../connect/start-session.ts");
  await import("../books/hold-removal.ts");
  await import("../reading/clear-status.ts");
  await import("../session/confirm-sign-out.ts");
}, 30_000);

beforeEach(() => {
  // The held deletions and the session are kept in their modules.
  vi.resetModules();
  phone.currentState = "active";
  phone.appState.clear();
  phone.shown = [];
  phone.felt = [];
  phone.isScreenReaderOn = false;
  phone.closeSnackbar.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

let isAnswering = () => false;

/**
 * Lets the server in this process answer, for which no time passes, and what
 * the phone asks next, until there was nothing to answer for a while.
 */
const answered = async () => {
  for (let idleTurns = 0; idleTurns < 50; idleTurns++) {
    await new Promise((resolve) => setImmediate(resolve));
    if (isAnswering()) idleTurns = 0;
  }
};

async function setup() {
  const household = await queueHousehold(createTestApp());
  const { admin, member, net, db } = household;
  phone.db = db;
  vi.stubGlobal("fetch", net.fetch);
  isAnswering = () => net.answering > 0;

  const { heldDeletions } = await import("./held.ts");
  const { refresh, refreshCopy } = await import("./refresh.ts");
  const { queueChange } = await import("./save-change.ts");
  const { callServer } = await import("../server/call.ts");
  const session = await import("../session/session.ts");
  const { unsent } = await import("../session/confirm-sign-out.ts");
  const { removeBooks } = await import("../../data/queue.ts");
  const version = await import("../../data/version.ts");

  const signIn = ({ id, token }: { id: string; token: string }) =>
    session.signedIn(address, token, {
      id,
      name: id,
    } as import("../session/session.ts").User);
  signIn(admin);
  await refresh();

  const genre = listGenres(db).find(({ key }) => key === "fantasy")?.id ?? "";
  const key = `genre:${genre}` as const;
  /** Whether the list of genres shows it. */
  const isShown = () =>
    listGenres(db).some(({ id }) => id === genre) &&
    !heldDeletions.keys().has(key);
  /** Whether the list showed it at any time from now on. */
  const watch = () => {
    let wasShown = isShown();
    const look = () => {
      wasShown ||= isShown();
    };
    heldDeletions.subscribe(look);
    version.subscribe(look);
    return () => wasShown;
  };

  const shown = {
    undoLabel: "Undo",
    errorMessage: (error: Error) => `Sorry: ${error.constructor.name}.`,
    notDeleted: (name: string, reason: string) => `${name} stays. ${reason}`,
    notDeletedBoth: (first: string, second: string, reason: string) =>
      `${first} and ${second} stay. ${reason}`,
    notDeletedMany: (number: number, reason: string) =>
      `${number} stay. ${reason}`,
  };
  const deleteGenre = () =>
    callServer((api) => api.genres[":id"].$delete({ param: { id: genre } }));
  const holdGenre = (options: Partial<HoldOptions> = {}) =>
    heldDeletions.hold(
      {
        keys: [key],
        name: "Fantasy",
        send: deleteGenre,
        refresh: refreshCopy,
        ...options,
      },
      shown,
    );
  /** A deletion that waits in the queue without a connection. */
  const holdBook = (bookId: string, options: Partial<HoldOptions> = {}) =>
    heldDeletions.hold(
      {
        keys: [`book:${bookId}`],
        name: "Letters",
        send: async () =>
          queueChange((db, actor) =>
            removeBooks(db, actor, { bookIds: [bookId] }),
          ),
        refresh: null,
        ...options,
      },
      shown,
    );

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const pass = async (ms: number) => {
    // Not the async kind, in which a timer of 0 ms takes one.
    vi.advanceTimersByTime(ms);
    await answered();
    // The moment in which React Query tells its pages.
    await vi.advanceTimersByTimeAsync(0);
  };
  return {
    ...household,
    heldDeletions,
    refresh,
    session,
    signIn,
    unsent,
    key,
    isShown,
    watch,
    holdGenre,
    holdBook,
    /** The deletions that reached the server. */
    sent: () =>
      net.reached.filter(
        (request) =>
          request.startsWith("DELETE /api/v1/genres") ||
          request.endsWith("/books/remove"),
      ),
    failDeletions: (fault: Fault) => {
      net.fault = ({ method }) => (method === "DELETE" ? fault : undefined);
    },
    onServer: async () => {
      const res = await member.api.genres.$get();
      const { items } = await res.json();
      return items.some(({ id }) => id === genre);
    },
    pass,
    /** Until a deletion was sent, its row has closed and the copy is refreshed. */
    passAll: async () => {
      await pass(actionTimes.held);
      await pass(1_000);
    },
    moveApp: async (state: "active" | "inactive" | "background") => {
      phone.currentState = state;
      for (const listener of [...phone.appState]) listener(state);
      await answered();
    },
  };
}

describe("a held deletion", () => {
  it("can be taken back for ten seconds, and nothing is sent", async () => {
    const h = await setup();
    h.holdGenre();
    expect(h.isShown()).toBe(false);
    await h.pass(actionTimes.held - 1);
    expect(h.heldDeletions.phase(h.key)).toBe("held");
    h.heldDeletions.undo(h.key);
    expect(h.isShown()).toBe(true);
    expect(phone.felt).toEqual(["press", "press"]);
    await h.passAll();
    expect(h.sent()).toEqual([]);
  });

  it("is sent once when its time is up, and never shows up again", async () => {
    const h = await setup();
    h.holdGenre();
    const wasShown = h.watch();
    await h.pass(actionTimes.held - 1);
    expect(h.sent()).toEqual([]);
    await h.pass(1);
    expect(h.sent()).toHaveLength(1);
    await h.passAll();
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(wasShown()).toBe(false);
    expect(await h.onServer()).toBe(false);
    expect(h.sent()).toHaveLength(1);
    expect(phone.shown).toEqual([]);
  });

  it("closes its row before the list loses it", async () => {
    const h = await setup();
    h.holdGenre();
    const phases = [h.heldDeletions.phase(h.key)];
    h.heldDeletions.subscribe(() => {
      const phase = h.heldDeletions.phase(h.key);
      if (phase !== phases.at(-1)) phases.push(phase);
    });
    const release = Promise.withResolvers<undefined>();
    h.net.fault = ({ method }) =>
      method === "DELETE" ? release.promise : undefined;
    await h.pass(actionTimes.held);
    expect(phases).toEqual(["held", "sending"]);
    release.resolve(undefined);
    await answered();
    expect(phases).toEqual(["held", "sending", "gone"]);
    expect(listGenres(h.db).some(({ id }) => h.key.endsWith(id))).toBe(true);
    await h.pass(1_000);
    expect(phases).toEqual(["held", "sending", "gone", "none"]);
  });

  it("stays away until the phone's copy could be refreshed", async () => {
    const h = await setup();
    h.holdGenre();
    const wasShown = h.watch();
    h.net.fault = ({ method }) => (method === "DELETE" ? undefined : "fail");
    await h.passAll();
    expect(await h.onServer()).toBe(false);
    expect(h.isShown()).toBe(false);
    h.net.fault = () => undefined;
    await h.refresh();
    await h.pass(0);
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(wasShown()).toBe(false);
  });

  it("stays away until a page of React Query has the new data", async () => {
    const h = await setup();
    const client = new QueryClient();
    const links = ["own"];
    const page = new QueryObserver(client, {
      queryKey: ["links"],
      queryFn: async () => [...links],
    });
    let shown: string[] = [];
    let wasShown = false;
    const look = () => {
      wasShown ||=
        shown.includes("own") &&
        !h.heldDeletions.keys().has("wishlistLink:own");
    };
    // As `useQuery` does it, which tells its page a moment after the data is there.
    page.subscribe(
      notifyManager.batchCalls(({ data = [] }) => {
        shown = data;
        look();
      }),
    );
    await h.pass(10);
    expect(shown).toEqual(["own"]);

    h.holdGenre({
      keys: ["wishlistLink:own"],
      send: async () => links.pop(),
      refresh: () => client.invalidateQueries({ queryKey: ["links"] }),
    });
    wasShown = false;
    h.heldDeletions.subscribe(look);
    await h.passAll();
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(shown).toEqual([]);
    expect(wasShown).toBe(false);
  });

  it("knows how long it can still be taken back", async () => {
    const h = await setup();
    h.holdGenre();
    await h.pass(4_000);
    expect(h.heldDeletions.msLeft(h.key)).toBe(6_000);
  });

  it("waits longer while a screen reader is on, but not once the app is left", async () => {
    const h = await setup();
    phone.isScreenReaderOn = true;
    h.holdGenre({ message: "Fantasy deleted" });
    expect(h.heldDeletions.msLeft(h.key)).toBe(30_000);
    expect(phone.shown).toMatchObject([{ undoMs: 30_000 }]);
    await h.pass(29_999);
    expect(h.heldDeletions.phase(h.key)).toBe("held");
    await h.moveApp("background");
    expect(h.sent()).toHaveLength(1);
  });

  it("knows how high its row was as long as it is held", async () => {
    const h = await setup();
    h.holdGenre();
    h.heldDeletions.keepHeight(h.key, 92);
    await h.pass(4_000);
    expect(h.heldDeletions.height(h.key)).toBe(92);
    h.heldDeletions.undo(h.key);
    expect(h.heldDeletions.height(h.key)).toBe(0);
    h.heldDeletions.keepHeight(h.key, 92);
    h.holdGenre();
    expect(h.heldDeletions.height(h.key)).toBe(0);
  });
});

describe("leaving the app", () => {
  it("sends what is held once in the background, not while inactive", async () => {
    const h = await setup();
    h.holdGenre();
    await h.moveApp("inactive");
    expect(h.sent()).toEqual([]);
    await h.moveApp("active");
    expect(h.sent()).toEqual([]);
    await h.moveApp("background");
    expect(h.sent()).toHaveLength(1);
    await h.moveApp("active");
    await h.moveApp("background");
    await h.passAll();
    expect(h.sent()).toHaveLength(1);
  });

  it("writes a change for the queue before the app can be stopped", async () => {
    const h = await setup();
    const { waitingCount } = await import("../../data/queue-list.ts");
    h.holdBook(h.books.letters);
    void h.moveApp("background");
    expect(waitingCount(h.db)).toBe(1);
  });

  it("tells a failure when somebody is there to see it", async () => {
    const h = await setup();
    h.holdGenre();
    h.failDeletions("fail");
    await h.moveApp("background");
    expect(h.isShown()).toBe(true);
    expect(phone.shown).toEqual([]);
    await h.moveApp("active");
    await h.pass(0);
    expect(phone.shown).toEqual([
      { message: "Fantasy stays. Sorry: Unreachable.", tone: "error" },
    ]);
    await h.moveApp("background");
    await h.moveApp("active");
    expect(phone.shown).toHaveLength(1);
  });

  const lent = { errorMessage: () => "It is lent out." };
  const offline = { errorMessage: () => "No connection." };
  it.each([
    [
      "names two that failed meanwhile",
      [
        { name: "Dune", ...offline },
        { name: "Emma", ...offline },
      ],
      "Dune and Emma stay. No connection.",
    ],
    [
      "says why each of two failed meanwhile",
      [
        { name: "Dune", ...lent },
        { name: "Emma", ...offline },
      ],
      "Dune stays. It is lent out. Emma stays. No connection.",
    ],
    [
      "counts three that failed meanwhile, with each reason once",
      [
        { name: "Dune", ...offline },
        { name: "Emma", ...lent },
        { name: "Ulysses", ...offline },
      ],
      "3 stay. No connection. It is lent out.",
    ],
  ])("%s", async (_, deletions, message) => {
    const h = await setup();
    for (const [index, deletion] of deletions.entries()) {
      h.holdGenre({ ...deletion, keys: [`genre:${index}`] });
    }
    h.failDeletions("fail");
    await h.moveApp("background");
    phone.felt = [];
    await h.moveApp("active");
    await h.pass(0);
    expect(phone.shown).toEqual([{ message, tone: "error" }]);
    expect(phone.felt).toEqual(["failed"]);
  });

  it("tells those together whose answers are given up on the way back", async () => {
    const h = await setup();
    h.failDeletions("hang");
    h.holdGenre({ name: "Dune", keys: ["genre:1"] });
    h.holdGenre({ name: "Emma", keys: ["genre:2"] });
    await h.moveApp("background");
    await h.moveApp("active");
    await h.pass(10_000);
    expect(phone.shown).toEqual([
      { message: "Dune and Emma stay. Sorry: Unreachable.", tone: "error" },
    ]);
  });
});

describe("a refusal", () => {
  it.each([
    ["an error of the server", 500, "ApiError"],
    ["no connection", "fail", "Unreachable"],
    [
      "a 404 that is not the API's",
      new Response("", { status: 404 }),
      "ApiError",
    ],
  ] as const)(
    "brings the thing back after %s and says why",
    async (_, fault, reason) => {
      const h = await setup();
      h.holdGenre();
      h.failDeletions(fault);
      await h.pass(actionTimes.held);
      expect(h.isShown()).toBe(true);
      expect(phone.shown).toEqual([
        { message: `Fantasy stays. Sorry: ${reason}.`, tone: "error" },
      ]);
      expect(phone.felt).toEqual(["press", "failed"]);
    },
  );

  it("comes in the feature's own words where it has some", async () => {
    const h = await setup();
    h.holdBook(h.books.hobbit, { errorMessage: () => "It is lent out." });
    await h.pass(actionTimes.held);
    expect(phone.shown).toMatchObject([
      { message: "Letters stays. It is lent out." },
    ]);
  });

  it("does not wait for an answer that never comes", async () => {
    const h = await setup();
    h.holdGenre();
    h.failDeletions("hang");
    await h.pass(actionTimes.held);
    expect(h.isShown()).toBe(false);
    await h.pass(10_000);
    expect(h.isShown()).toBe(true);
    expect(phone.shown).toHaveLength(1);
  });

  it("follows the server when the answer comes too late", async () => {
    const h = await setup();
    h.holdGenre();
    const release = Promise.withResolvers<undefined>();
    h.net.fault = ({ method }) =>
      method === "DELETE" ? release.promise : undefined;
    await h.pass(actionTimes.held);
    await h.pass(10_000);
    expect(h.isShown()).toBe(true);
    release.resolve(undefined);
    await answered();
    expect(await h.onServer()).toBe(false);
    expect(h.isShown()).toBe(false);
    expect(phone.shown).toHaveLength(1);
  });

  it("follows the server when only the answer was lost", async () => {
    const h = await setup();
    h.holdGenre();
    h.failDeletions("drop");
    await h.pass(actionTimes.held);
    expect(await h.onServer()).toBe(false);
    expect(h.isShown()).toBe(false);
  });

  it("is none when somebody else has deleted the thing already", async () => {
    const h = await setup();
    h.holdGenre();
    h.holdBook(h.books.letters);
    await h.admin.api.genres[":id"].$delete({
      param: { id: h.key.slice("genre:".length) },
    });
    const { removeBooks } = await import("../../data/queue.ts");
    removeBooks(h.db, h.actor, { bookIds: [h.books.letters] });
    await h.passAll();
    expect(phone.shown).toEqual([]);
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(h.isShown()).toBe(false);
  });
});

describe("removing books", () => {
  /** How the book page removes a book, and one of its copies. */
  async function setupRemoving() {
    const h = await setup();
    const { getBook } = await import("../../data/library.ts");
    const { heldBook, heldCopy } = await import("../books/removal.ts");
    const { holdBook } = await import("../books/hold-removal.ts");
    const words = {
      undoLabel: "Undo",
      errorMessage: (error: Error) => error.constructor.name,
      notDeleted: (name: string, reason: string) => `${name}: ${reason}`,
      notDeletedBoth: () => "",
      notDeletedMany: () => "",
    };
    type Words = Parameters<typeof holdBook>[1];
    const { letters, momo } = h.books;
    return {
      ...h,
      isHeld: (bookId: string) => h.heldDeletions.keys().has(heldBook(bookId)),
      removeBook: (bookId: string) => {
        const book = getBook(h.db, bookId);
        if (!book) throw new Error("no such book");
        holdBook(book, {
          hold: (options) => h.heldDeletions.hold(options, words),
          t: ((key: string, values: object) =>
            [key, ...Object.values(values ?? {})].join(" ")) as Words["t"],
          errorMessage: words.errorMessage,
        });
      },
      removeCopy: (bookId: string, copyId: string) =>
        h.heldDeletions.hold(
          {
            keys: [heldCopy(copyId)],
            name: "The copy",
            send: async () => {
              const param = { id: bookId, copyId };
              await h.admin.api.books[":id"].copies[":copyId"].$delete({
                param,
              });
            },
            refresh: h.refresh,
          },
          words,
        ),
      onServer: async () => {
        const has = async (id: string) =>
          (await h.member.api.books[":id"].$get({ param: { id } })).ok;
        return { letters: await has(letters), momo: await has(momo) };
      },
      undoMessage: () => phone.shown.at(-1)?.action?.onPress(),
      letters,
      momo,
    };
  }

  it("brings back the copy that was removed before its book", async () => {
    const h = await setupRemoving();
    h.removeCopy(h.letters, h.copies.letters);
    h.removeBook(h.letters);
    h.undoMessage();
    expect(h.heldDeletions.keys().size).toBe(0);
    await h.passAll();
    expect(await h.onServer()).toEqual({ letters: true, momo: true });
  });

  it("brings back a copy that was removed after its book", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    await h.pass(4_000);
    h.removeCopy(h.letters, h.copies.letters);
    h.undoMessage();
    expect(h.heldDeletions.keys().size).toBe(0);
    await h.passAll();
    expect(await h.onServer()).toEqual({ letters: true, momo: true });
  });

  it("brings back the copies of all books that joined", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    h.removeCopy(h.letters, h.copies.letters);
    h.removeCopy(h.momo, h.copies.momo);
    h.removeBook(h.momo);
    h.removeCopy(h.momo, h.copies.momo);
    h.heldDeletions.undo(`book:${h.letters}`);
    expect(h.heldDeletions.keys().size).toBe(0);
    await h.passAll();
    expect(await h.onServer()).toEqual({ letters: true, momo: true });
  });

  it("joins one that can still be undone, for another ten seconds", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    await h.pass(6_000);
    h.removeBook(h.momo);
    expect(phone.shown.map(({ message }) => message)).toEqual([
      "copies.removedBook Letters",
      "remove.done 2",
    ]);
    expect(phone.felt).toEqual(["press", "press"]);
    await h.pass(actionTimes.held - 1);
    expect(h.sent()).toEqual([]);
    h.undoMessage();
    expect([h.isHeld(h.letters), h.isHeld(h.momo)]).toEqual([false, false]);
    await h.passAll();
    expect(await h.onServer()).toEqual({ letters: true, momo: true });
  });

  it("sends those that joined together", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    h.removeBook(h.momo);
    await h.passAll();
    expect(h.sent()).toEqual(["POST /api/v1/books/remove"]);
    expect(await h.onServer()).toEqual({ letters: false, momo: false });
  });

  it("joins none that was undone or sent", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    h.undoMessage();
    h.removeBook(h.momo);
    expect(phone.shown.at(-1)?.message).toBe("copies.removedBook Momo");
    await h.passAll();
    h.removeBook(h.letters);
    expect(phone.shown.at(-1)?.message).toBe("copies.removedBook Letters");
  });

  it("goes on without a book that somebody else has deleted", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    h.removeBook(h.momo);
    const { removeBooks } = await import("../../data/queue.ts");
    removeBooks(h.db, h.actor, { bookIds: [h.letters] });
    await h.passAll();
    expect(await h.onServer()).toEqual({ letters: false, momo: false });
  });

  it("brings all back when one was lent, and names that one", async () => {
    const h = await setupRemoving();
    h.removeBook(h.letters);
    h.removeBook(h.momo);
    const { lendCopy } = await import("../../data/queue.ts");
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { name: "Lena" },
      startedOn: "2026-11-20",
    });
    await h.pass(actionTimes.held);
    expect(phone.shown.at(-1)).toEqual({
      message: "library:books 2: remove.lent Momo",
      tone: "error",
    });
    expect([h.isHeld(h.letters), h.isHeld(h.momo)]).toEqual([false, false]);
  });
});

describe("clearing a status", () => {
  /** Dune, which is being read, and how its status is cleared. */
  async function setupClearing() {
    const h = await setup();
    const { getMyReading } = await import("../../data/reading.ts");
    const {
      chooseFinished,
      chooseStatus,
      clearingKey,
      dropClearing,
      sendClearing,
      statusKey,
    } = await import("../reading/clear-status.ts");
    const { refreshCopy } = await import("./refresh.ts");
    const queue = await import("../../data/queue.ts");
    const bookId = h.books.dune;
    const reading = () => getMyReading(h.db, h.admin.id, bookId);
    const current = () => reading()?.current;
    const refused = vi.fn();
    return {
      ...h,
      bookId,
      current,
      queue,
      dropClearing,
      reading,
      refused,
      choose: (status: ReadingStatus) =>
        status === "read"
          ? chooseFinished(
              bookId,
              () => {
                const date = toIsoDate(new Date());
                queue.finishBook(h.db, h.actor, { bookId, date });
                return null;
              },
              refused,
            )
          : chooseStatus(bookId, status, refused),
      isCleared: (read: Parameters<typeof statusKey>[0]) =>
        h.heldDeletions.keys().has(statusKey(read)),
      /** The clearings that reached the server. */
      cleared: () =>
        h.net.reached.filter((request) =>
          request.startsWith("DELETE /api/v1/reading"),
        ),
      clear: () => {
        const seen = current();
        if (!seen) throw new Error("Dune has no status");
        h.heldDeletions.hold(
          {
            keys: [statusKey(seen), clearingKey(bookId)],
            name: "Your status",
            send: () => sendClearing(bookId, seen, () => {}),
            refresh: refreshCopy,
          },
          {
            undoLabel: "",
            errorMessage: () => "",
            notDeleted: (name) => `${name} stays.`,
            notDeletedBoth: () => "",
            notDeletedMany: () => "",
          },
        );
      },
      serverStatus: async () => {
        const param = { bookId };
        const res = await h.admin.api.reading.books[":bookId"].$get({ param });
        return (await res.json()).current?.status;
      },
    };
  }

  it("first sends the change that made the status", async () => {
    const h = await setupClearing();
    const today = "2026-11-20";
    h.net.fault = () => "fail";
    h.queue.finishBook(h.db, h.actor, { bookId: h.bookId, date: today });
    h.clear();
    h.net.fault = () => undefined;
    await h.pass(actionTimes.held);
    expect(phone.shown).toEqual([]);
    expect(await h.serverStatus()).toBeUndefined();
  });

  it("is taken back by a new status without being felt as an undo", async () => {
    const h = await setupClearing();
    h.clear();
    expect(phone.felt).toEqual(["press"]);
    expect(h.dropClearing(h.bookId)).toBe(true);
    expect(phone.felt).toEqual(["press"]);
    expect(h.dropClearing(h.bookId)).toBe(false);
    await h.pass(actionTimes.held);
    expect(await h.serverStatus()).toBe("reading");
  });

  it("leaves a status alone that somebody set meanwhile", async () => {
    const h = await setupClearing();
    h.clear();
    await h.admin.api.reading.books[":bookId"].$put({
      param: { bookId: h.bookId },
      json: { status: "abandoned", date: "2026-11-20" },
    });
    await h.pass(actionTimes.held);
    expect(await h.serverStatus()).toBe("abandoned");
    expect(phone.shown).toEqual([]);
  });

  it("is not sent once the phone shows that somebody set another one", async () => {
    const h = await setupClearing();
    h.clear();
    await h.admin.api.reading.books[":bookId"].$put({
      param: { bookId: h.bookId },
      json: { status: "abandoned", date: "2026-11-20" },
    });
    await h.refresh();
    await h.passAll();
    expect(h.cleared()).toEqual([]);
    expect(h.current()?.status).toBe("abandoned");
  });

  it("says so when a change of the book keeps it from being cleared", async () => {
    const h = await setupClearing();
    h.net.fault = ({ method }) => (method === "POST" ? 500 : undefined);
    h.queue.finishBook(h.db, h.actor, { bookId: h.bookId, date: "2026-11-20" });
    h.clear();
    await h.pass(actionTimes.held);
    expect(h.cleared()).toHaveLength(1);
    expect(phone.shown).toEqual([
      { message: "Your status stays.", tone: "error" },
    ]);
  });

  it("starts afresh after it, also when the connection is gone by then", async () => {
    const h = await setupClearing();
    const before = h.current()?.id;
    h.clear();
    h.net.fault = ({ method }) => (method === "DELETE" ? undefined : "fail");
    await h.passAll();
    expect(h.cleared()).toHaveLength(1);
    expect(h.current()).toBeNull();
    expect(h.choose("want")).toBe(true);
    expect(h.refused).toHaveBeenLastCalledWith(null);
    expect(h.current()).toMatchObject({ status: "want" });
    expect(h.current()?.id).not.toBe(before);
    h.net.fault = () => undefined;
    await h.refresh();
    expect(await h.serverStatus()).toBe("want");
    expect(h.reading()).toMatchObject({
      current: { status: "want" },
      earlier: [],
    });
  });

  it("keeps the last choice made while it is being sent", async () => {
    const h = await setupClearing();
    h.clear();
    const release = Promise.withResolvers<undefined>();
    h.net.fault = ({ method }) =>
      method === "DELETE" ? release.promise : undefined;
    await h.pass(actionTimes.held);
    expect(h.choose("reading")).toBe(false);
    expect(h.choose("want")).toBe(false);
    expect(h.refused).not.toHaveBeenCalled();
    expect(h.current()?.status).toBe("reading");
    release.resolve(undefined);
    await answered();
    await h.passAll();
    expect(h.refused).toHaveBeenCalledExactlyOnceWith(null);
    expect(await h.serverStatus()).toBe("want");
    expect(h.reading()).toMatchObject({
      current: { status: "want" },
      earlier: [],
    });
  });

  it("gives that choice to the status that could not be cleared", async () => {
    const h = await setupClearing();
    const id = h.current()?.id;
    h.clear();
    h.failDeletions("hang");
    await h.pass(actionTimes.held);
    expect(h.choose("want")).toBe(false);
    await h.pass(10_000);
    expect(h.current()).toMatchObject({ id, status: "want" });
  });

  it("keeps the same status chosen again when the answer to it is lost", async () => {
    const { waitingCount } = await import("../../data/queue-list.ts");
    const h = await setupClearing();
    await h.refresh();
    h.clear();
    const release = Promise.withResolvers<Fault>();
    h.net.fault = ({ method }) =>
      method === "DELETE" ? release.promise : "fail";
    await h.pass(actionTimes.held);
    expect(h.choose("reading")).toBe(false);
    release.resolve("drop");
    await answered();
    expect(h.cleared()).toHaveLength(1);
    expect(h.refused).toHaveBeenCalledExactlyOnceWith(null);
    expect(waitingCount(h.db)).toBe(1);
  });

  describe("of which somebody set another one meanwhile", () => {
    const date = "2026-11-20";

    /** The clearing is on its way; `begin` leads to the status it clears. */
    async function setupOvertaken(
      begin?: (h: Awaited<ReturnType<typeof setupClearing>>) => void,
      other: "want" | "abandoned" = "abandoned",
    ) {
      const h = await setupClearing();
      begin?.(h);
      await h.refresh();
      const seen = h.current();
      h.clear();
      await h.admin.api.reading.books[":bookId"].$put({
        param: { bookId: h.bookId },
        json: { status: other, date },
      });
      const release = Promise.withResolvers<undefined>();
      h.net.fault = ({ method }) =>
        method === "DELETE" ? release.promise : undefined;
      await h.pass(actionTimes.held);
      return {
        ...h,
        seen,
        /** Lets the server answer the clearing, and then no more or as `next`. */
        release: async (next?: Fault) => {
          h.net.fault = ({ method }) =>
            method === "DELETE" ? release.promise : next;
          release.resolve(undefined);
          await answered();
        },
      };
    }

    it("makes the waiting choice as soon as the phone knows that one", async () => {
      const h = await setupOvertaken();
      expect(h.choose("want")).toBe(false);
      await h.release();
      expect(h.refused).toHaveBeenCalledExactlyOnceWith(null);
      expect(h.current()).toMatchObject({ status: "want" });
      await h.passAll();
      expect(await h.serverStatus()).toBe("want");
      expect(phone.shown).toEqual([]);
    });

    it("sets the cleared one again only once it no longer counts as cleared", async () => {
      const h = await setupOvertaken();
      const looksCleared: boolean[] = [];
      h.refused.mockImplementation(() => {
        const current = h.current();
        looksCleared.push(current !== null && h.isCleared(current));
      });
      expect(h.choose("reading")).toBe(false);
      await h.release();
      expect(h.current()).toMatchObject({ status: "abandoned" });
      expect(h.choose("reading")).toBe(false);
      await h.passAll();
      expect(h.refused).toHaveBeenCalledExactlyOnceWith(null);
      expect(looksCleared).toEqual([false]);
      expect(h.current()).toMatchObject({ id: h.seen?.id, status: "reading" });
      await h.refresh();
      expect(await h.serverStatus()).toBe("reading");
    });

    it("lets a choice that need not wait replace one that waits", async () => {
      const h = await setupOvertaken();
      h.choose("reading");
      await h.release();
      expect(h.choose("want")).toBe(true);
      await h.passAll();
      expect(h.current()).toMatchObject({ status: "want" });
      expect(h.refused).toHaveBeenCalledOnce();
    });

    it("says that it stays when the phone cannot fetch the other one", async () => {
      const h = await setupOvertaken();
      await h.release("hang");
      await h.pass(10_000);
      expect(phone.shown).toMatchObject([{ message: "Your status stays." }]);
      expect(h.current()).toEqual(h.seen);
      await h.pass(60_000);
      expect(h.current()).toEqual(h.seen);
    });

    const books = {
      "being read": undefined,
      finished: ({ db, actor, queue, bookId }) => {
        queue.finishBook(db, actor, { bookId, date });
      },
      "read again": ({ db, actor, queue, bookId }) => {
        queue.finishBook(db, actor, { bookId, date });
        queue.setReadingStatus(db, actor, { bookId, status: "reading", date });
      },
      "stopped before": ({ db, actor, queue, bookId }) => {
        for (const status of ["abandoned", "want", "reading"] as const) {
          queue.setReadingStatus(db, actor, { bookId, status, date });
        }
      },
    } satisfies Record<string, Parameters<typeof setupOvertaken>[0]>;

    it.each([
      ["want", "being read", 0],
      ["reading", "being read", 0],
      ["read", "finished", 0],
      ["read", "read again", 1],
      ["abandoned", "read again", 1],
      ["abandoned", "stopped before", 1],
    ] as const)(
      "keeps the waiting choice of %s in the queue without a connection, for a book %s",
      async (status, book, earlierReads) => {
        const { listRefused, waitingCount } = await import(
          "../../data/queue-list.ts"
        );
        // A finished book cannot be stopped.
        const other =
          status === "abandoned" || book === "finished" ? "want" : "abandoned";
        const h = await setupOvertaken(books[book], other);
        const reads = h.reading()?.earlier;
        expect(reads).toHaveLength(earlierReads);
        expect(h.choose(status)).toBe(false);
        await h.release("fail");
        expect(h.refused).toHaveBeenCalledExactlyOnceWith(null);
        expect(h.current()).toMatchObject({ id: h.seen?.id, status });
        expect(h.reading()?.earlier).toEqual(reads);
        expect(waitingCount(h.db)).toBe(1);

        h.net.fault = () => undefined;
        await h.refresh();
        expect(listRefused(h.db)).toMatchObject([
          { error: { code: "reading_changed" } },
        ]);
        expect(h.current()).toMatchObject({ status: other });
      },
    );
  });

  it("does not bring a cleared finish back when the book is read again", async () => {
    const h = await setupClearing();
    h.queue.finishBook(h.db, h.actor, { bookId: h.bookId, date: "2026-11-20" });
    const id = h.current()?.id;
    h.clear();
    expect(h.choose("reading")).toBe(true);
    expect(h.reading()).toMatchObject({
      current: { id, status: "reading" },
      earlier: [],
    });
  });

  it("is taken back by choosing the same status again", async () => {
    const h = await setupClearing();
    h.clear();
    expect(h.choose("reading")).toBe(true);
    await h.passAll();
    expect(h.cleared()).toEqual([]);
    expect(h.current()?.status).toBe("reading");
  });
});

describe("the session", () => {
  it("is not left before the server has what was held", async () => {
    const h = await setup();
    h.holdGenre();
    const lost = await h.unsent();
    expect(h.sent()).toHaveLength(1);
    expect(lost.changes).toBe(0);
  });

  it("is not left without counting a deletion that could not be sent", async () => {
    const h = await setup();
    h.holdBook(h.books.letters);
    h.net.fault = () => "fail";
    expect((await h.unsent()).changes).toBe(1);
  });

  it("takes nothing held to another person", async () => {
    const h = await setup();
    h.holdGenre();
    h.holdBook(h.books.letters);
    h.session.signOut();
    h.signIn(h.member);
    await h.passAll();
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(h.sent()).toEqual([]);
    expect(await h.onServer()).toBe(true);
  });

  it("keeps for the same person what was held when it expired", async () => {
    const h = await setup();
    h.holdGenre();
    h.holdBook(h.books.letters);
    h.session.sessionExpired();
    await answered();
    expect(h.sent()).toEqual([]);
    expect(h.isShown()).toBe(true);
    expect((await h.unsent()).changes).toBe(1);
    h.signIn(h.admin);
    await h.refresh();
    expect(h.sent()).toEqual(["POST /api/v1/books/remove"]);
  });
});

describe("signing in", () => {
  it("is not over before what was held has its answer", async () => {
    const h = await setup();
    const { startSession } = await import("../connect/start-session.ts");
    h.holdGenre();
    const release = Promise.withResolvers<undefined>();
    h.net.fault = ({ method }) =>
      method === "DELETE" ? release.promise : undefined;
    await h.pass(actionTimes.held);
    h.session.sessionExpired();

    let isOver = false;
    const { id, token } = h.admin;
    const started = startSession(
      address,
      async () => ({
        ok: true,
        token,
        user: { id } as import("../session/session.ts").User,
      }),
      async () => true,
    ).then((problem) => {
      isOver = true;
      return problem;
    });
    await answered();
    expect(isOver).toBe(false);
    release.resolve(undefined);
    expect(await started).toBe(null);
    expect(h.session.getSession().token).toBe(token);
  });

  it("says why it was refused", async () => {
    const { startSession } = await import("../connect/start-session.ts");
    const refused = async () => ({ ok: false, error: "invalid" }) as const;
    expect(await startSession(address, refused, async () => true)).toBe(
      "invalid",
    );
  });
});

describe("a message at the bottom", () => {
  it("offers Undo for as long, and brings everything back", async () => {
    const h = await setup();
    h.holdGenre({ keys: [h.key, "genre:other"], message: "2 genres deleted" });
    h.holdGenre({ keys: [h.key, "genre:other"], message: "2 genres deleted" });
    expect(phone.shown).toEqual([
      {
        message: "2 genres deleted",
        undoMs: actionTimes.held,
        undoMsLeft: expect.any(Function),
        action: { label: "Undo", onPress: expect.any(Function) },
      },
    ]);
    phone.shown[0]?.action?.onPress();
    expect(h.heldDeletions.keys().size).toBe(0);
    expect(phone.felt).toEqual(["press", "press"]);
    await h.passAll();
    expect(h.sent()).toEqual([]);
  });

  it("knows what is left of it, also after the Control Centre", async () => {
    const h = await setup();
    h.holdGenre({ message: "Fantasy deleted" });
    await h.moveApp("inactive");
    await h.pass(4_000);
    await h.moveApp("active");
    expect(phone.shown[0]?.undoMsLeft?.()).toBe(6_000);
  });

  it("closes when all of it was taken back elsewhere", async () => {
    const h = await setup();
    h.holdGenre({ keys: [h.key, "genre:other"], message: "2 genres deleted" });
    h.holdBook(h.books.letters);
    h.heldDeletions.undo(`book:${h.books.letters}`);
    expect(phone.closeSnackbar).not.toHaveBeenCalled();
    h.heldDeletions.undo("genre:other");
    expect(phone.closeSnackbar).toHaveBeenCalledOnce();
  });

  it("closes the moment the deletion is sent, also for a screen reader", async () => {
    const h = await setup();
    h.holdGenre({ message: "Fantasy deleted" });
    await h.pass(actionTimes.held - 1);
    expect(phone.closeSnackbar).not.toHaveBeenCalled();
    h.failDeletions("hang");
    await h.pass(1);
    expect(phone.closeSnackbar).toHaveBeenCalledOnce();
    phone.shown[0]?.action?.onPress();
    expect(h.isShown()).toBe(false);
  });
});
