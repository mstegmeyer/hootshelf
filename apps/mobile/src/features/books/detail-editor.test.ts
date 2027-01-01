import { describe, expect, test, vi } from "vitest";
import type { BookChange, EditedBook } from "./book-details.ts";
import { createDetailEditor } from "./detail-editor.ts";

const book: EditedBook = {
  title: "Dune",
  subtitle: null,
  authors: ["Frank Herbert"],
  narrators: [],
  sortAs: "Herbert, Frank",
  series: { name: "Dune", position: 1 },
  genre: null,
  description: null,
  pageCount: 412,
  duration: null,
  publishedYear: 1965,
  language: "en",
  isbns: [],
  files: [],
};

const editor = (answer = () => Promise.resolve()) => {
  const copy = { book, refreshed: {} as Partial<EditedBook> };
  const send = vi.fn((_change: BookChange) => answer());
  return {
    copy,
    send,
    ...createDetailEditor({
      send,
      read: () => copy.book,
      refresh: async () => {
        copy.book = { ...copy.book, ...copy.refreshed };
      },
    }),
  };
};

/** An editor whose saves wait to be let through. */
const slowEditor = () => {
  const done: (() => void)[] = [];
  const e = editor(() => new Promise<void>((resolve) => done.push(resolve)));
  return {
    ...e,
    answer: async () => {
      await settle();
      done.shift()?.();
      await settle();
    },
  };
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("createDetailEditor", () => {
  test("sends nothing for a field that was only opened, whatever changed meanwhile", async () => {
    const e = editor();
    await e.open("title");
    e.copy.book = { ...book, title: "Dune Messiah" };
    expect(await e.save()).toBe(true);
    expect(e.send).not.toHaveBeenCalled();
    expect(e.state().open).toBeNull();
  });

  test("saves the open row before another opens", async () => {
    const e = editor();
    await e.open("title");
    e.type("Dune!");
    await e.open("publishedYear");
    expect(e.send.mock.calls).toEqual([[{ title: "Dune!" }]]);
    expect(e.state().open?.key).toBe("publishedYear");
  });

  test("keeps what was typed when it is refused, and opens no other", async () => {
    const e = editor(() => Promise.reject(new Error("offline")));
    await e.open("title");
    e.type("Dune!");
    await e.open("publishedYear");
    expect(e.state().open).toMatchObject({ key: "title", draft: "Dune!" });
    expect(e.state().errors.title).toEqual(new Error("offline"));
    e.type("");
    expect(await e.save()).toBe(false);
    expect(e.state().errors.title).toBe("noTitle");
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  test("closes a refused row with the old value when cancelled", async () => {
    const e = editor();
    await e.open("title");
    e.type("");
    await e.save();
    e.cancel();
    expect(e.state().open).toBeNull();
    expect(e.state().errors.title).toBeUndefined();
    await e.open("publishedYear");
    expect(e.state().open?.key).toBe("publishedYear");
    expect(e.send).not.toHaveBeenCalled();
  });

  test("sends once for a double press", async () => {
    const e = editor();
    await e.open("title");
    e.type("Dune!");
    await Promise.all([e.save(), e.save()]);
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  test("keeps open what was typed while the save ran", async () => {
    const e = slowEditor();
    await e.open("title");
    e.type("Dune!");
    const saved = e.save();
    e.type("Dune!!");
    await e.answer();
    await saved;
    expect(e.state().open).toMatchObject({ draft: "Dune!!", start: "Dune!" });
  });

  test("writes the old value again when it is confirmed while another is on its way", async () => {
    const e = slowEditor();
    await e.open("title");
    e.type("Dune!");
    e.save();
    e.type("Dune");
    const back = e.save();
    await settle();
    expect(e.send).toHaveBeenCalledTimes(1);
    await e.answer();
    e.copy.book = { ...book, title: "Dune!" };
    await e.answer();
    expect(await back).toBe(true);
    expect(e.send.mock.calls).toEqual([
      [{ title: "Dune!" }],
      [{ title: "Dune" }],
    ]);
    expect(e.state().open).toBeNull();
  });

  test("takes two saves in a row back to the value before the first", async () => {
    const e = slowEditor();
    await e.open("title");
    e.type("Dune!");
    e.save();
    e.type("Dune?");
    e.save();
    await settle();
    expect(e.send).toHaveBeenCalledTimes(1);
    e.copy.book = { ...book, title: "Dune!" };
    await e.answer();
    e.copy.book = { ...book, title: "Dune?" };
    await e.answer();
    expect(e.state().undos.title?.before).toEqual({ title: "Dune" });
  });

  test("builds new authors on a fresh copy", async () => {
    const e = editor();
    e.copy.refreshed = { sortAs: "Set elsewhere" };
    await e.open("authors");
    e.type("Brian Herbert");
    await e.save();
    expect(e.send).toHaveBeenCalledWith({
      authors: ["Brian Herbert"],
      sortAs: "Set elsewhere",
    });
  });

  test("closes the open field of a value that is taken", async () => {
    const e = editor();
    await e.open("title");
    e.type("Dune?");
    await e.apply("title", "Dune!");
    expect(e.state().open).toBeNull();
    await e.save();
    expect(e.send.mock.calls).toEqual([[{ title: "Dune!" }]]);
  });

  test("takes back only what the row still has", async () => {
    const e = editor();
    await e.apply("publishedYear", "2005");
    e.copy.book = { ...book, publishedYear: 2005 };
    await e.undo("publishedYear");
    expect(e.send).toHaveBeenLastCalledWith({ publishedYear: 1965 });

    e.copy.book = book;
    await e.apply("publishedYear", "2005");
    e.copy.book = { ...book, publishedYear: 2006 };
    await e.undo("publishedYear");
    expect(e.send).toHaveBeenCalledTimes(3);
    expect(e.state().undos.publishedYear).toBeUndefined();
  });

  test("keeps a series whose number was changed elsewhere", async () => {
    const e = editor();
    await e.apply("series", "Arrakis");
    e.copy.book = { ...book, series: { name: "Arrakis", position: 1 } };
    await e.apply("series", "Sand");
    e.copy.book = { ...book, series: { name: "Sand", position: 7 } };
    await e.undo("series");
    expect(e.send).toHaveBeenCalledTimes(2);
  });

  test("offers no undo once it is over", async () => {
    const e = editor();
    await e.apply("publishedYear", "2005");
    e.expire("publishedYear");
    await e.undo("publishedYear");
    expect(e.send).toHaveBeenCalledTimes(1);
  });
});
