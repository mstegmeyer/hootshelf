import { describe, expect, test, vi } from "vitest";
import type { EditedBook } from "./book-details.ts";
import { createDetailEditor } from "./detail-editor.ts";

const book: EditedBook = {
  title: "Dune",
  subtitle: null,
  authors: ["Frank Herbert"],
  narrators: [],
  sortAs: "Herbert, Frank",
  series: null,
  genre: null,
  description: null,
  pageCount: 412,
  duration: null,
  publishedYear: 1965,
  language: "en",
  isbns: [],
  files: [],
};

const editor = (send = vi.fn((_change: object) => Promise.resolve())) => ({
  send,
  ...createDetailEditor(send),
});

describe("createDetailEditor", () => {
  test("sends nothing for a field that was only opened, whatever changed meanwhile", async () => {
    const e = editor();
    await e.open(book, "title");
    expect(await e.save({ ...book, title: "Dune Messiah" })).toBe(true);
    expect(e.send).not.toHaveBeenCalled();
    expect(e.state().open).toBeNull();
  });

  test("saves the open row before another opens", async () => {
    const e = editor();
    await e.open(book, "title");
    e.type("Dune!");
    await e.open(book, "publishedYear");
    expect(e.send.mock.calls).toEqual([[{ title: "Dune!" }]]);
    expect(e.state().open?.key).toBe("publishedYear");
  });

  test("keeps what was typed when it is refused, and opens no other", async () => {
    const e = editor(vi.fn(() => Promise.reject(new Error("offline"))));
    await e.open(book, "title");
    e.type("Dune!");
    await e.open(book, "publishedYear");
    expect(e.state().open).toMatchObject({ key: "title", draft: "Dune!" });
    expect(e.state().errors.title).toEqual(new Error("offline"));
    e.type("");
    expect(await e.save(book)).toBe(false);
    expect(e.state().errors.title).toBe("noTitle");
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  test("sends once for a double press", async () => {
    const e = editor();
    await e.open(book, "title");
    e.type("Dune!");
    await Promise.all([e.save(book), e.save(book)]);
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  test("keeps open what was typed while the save ran", async () => {
    let done = () => {};
    const e = editor(
      vi.fn(() => new Promise<void>((resolve) => (done = resolve))),
    );
    await e.open(book, "title");
    e.type("Dune!");
    const saved = e.save(book);
    e.type("Dune!!");
    done();
    await saved;
    expect(e.state().open).toMatchObject({ draft: "Dune!!", start: "Dune!" });
  });

  test("takes back only what the row still has", async () => {
    const e = editor();
    await e.apply(book, "publishedYear", "2005");
    await e.undo({ ...book, publishedYear: 2005 }, "publishedYear");
    expect(e.send).toHaveBeenLastCalledWith({ publishedYear: 1965 });

    await e.apply(book, "publishedYear", "2005");
    await e.undo({ ...book, publishedYear: 2006 }, "publishedYear");
    expect(e.send).toHaveBeenCalledTimes(3);
    expect(e.state().undos.publishedYear).toBeUndefined();
  });

  test("offers no undo once it is over", async () => {
    const e = editor();
    await e.apply(book, "publishedYear", "2005");
    e.expire("publishedYear");
    await e.undo({ ...book, publishedYear: 2005 }, "publishedYear");
    expect(e.send).toHaveBeenCalledTimes(1);
  });
});
