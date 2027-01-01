import { type Language, resources } from "@hootshelf/locales/web";
import { createInstance } from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import { type Amounts, deedsText } from "./lede";

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources,
    fallbackLng: "en",
    defaultNS: "journal",
    interpolation: { escapeValue: false },
  }),
);

const hour = 3_600_000;
const nothing: Amounts = {
  byKind: { print: 0, ebook: 0, audiobook: 0, unknown: 0 },
  pages: 0,
  time: 0,
};
const all: Amounts = {
  byKind: { print: 13, ebook: 3, audiobook: 4, unknown: 0 },
  pages: 6879,
  time: 38 * hour,
};

function textOf(amounts: Amounts, language: Language = "en", name?: string) {
  const t = i18n.getFixedT(language, "journal");
  return deedsText({
    t,
    number: (value) => new Intl.NumberFormat(language).format(value),
    list: (items) => new Intl.ListFormat(language).format(items),
    who: name ? t("lede.member", { name }) : t("lede.you"),
    amounts,
  });
}

const some = (
  byKind: Partial<Amounts["byKind"]>,
  rest: Partial<Amounts> = {},
): Amounts => ({
  ...nothing,
  ...rest,
  byKind: { ...nothing.byKind, ...byKind },
});

describe("deedsText", () => {
  it("says it in one sentence in every language", () => {
    const nbsp = "\u00a0";
    const thin = "\u202f";
    expect(textOf(all)).toBe(
      "You read 13 printed books and 3 e-books, 6,879 pages in all, and listened to 4 audiobooks for 38 hours.",
    );
    expect(textOf(all, "de")).toBe(
      "Du hast 13 gedruckte Bücher und 3 E-Books gelesen, insgesamt 6.879 Seiten, und 4 Hörbücher gehört, insgesamt 38 Stunden.",
    );
    expect(textOf(all, "fr").replaceAll(thin, nbsp)).toBe(
      `Vous avez lu 13 livres imprimés et 3 e-books, 6${nbsp}879 pages en tout, et écouté 4 livres audio pendant 38 heures.`,
    );
    expect(textOf(all, "es")).toBe(
      "Has leído 13 libros impresos y 3 e-books, 6879 páginas en total, y escuchado 4 audiolibros durante 38 horas.",
    );
    expect(textOf(all, "it")).toBe(
      "Hai letto 13 libri cartacei e 3 e-book, 6879 pagine in tutto, e ascoltato 4 audiolibri per 38 ore.",
    );
    expect(textOf(all, "nl")).toBe(
      "Je hebt 13 gedrukte boeken en 3 e-books gelezen, in totaal 6.879 pagina’s, en naar 4 luisterboeken geluisterd, in totaal 38 uur.",
    );
  });

  it("has the singular for each number of its own", () => {
    const ones = some(
      { print: 1, ebook: 1, audiobook: 1 },
      { pages: 1, time: hour },
    );
    expect(textOf(ones)).toBe(
      "You read 1 printed book and 1 e-book, 1 page in all, and listened to 1 audiobook for 1 hour.",
    );
    expect(textOf(ones, "de")).toBe(
      "Du hast 1 gedrucktes Buch und 1 E-Book gelesen, insgesamt 1 Seite, und 1 Hörbuch gehört, insgesamt 1 Stunde.",
    );
  });

  it("names a member", () => {
    expect(textOf(some({ print: 2 }), "en", "Ben")).toBe(
      "Ben read 2 printed books.",
    );
    expect(textOf(some({ print: 2 }), "nl", "Ben")).toBe(
      "Ben heeft 2 gedrukte boeken gelezen.",
    );
  });

  it.each([
    [some({ print: 2 }), "You read 2 printed books."],
    [
      some({ print: 2 }, { pages: 400 }),
      "You read 2 printed books, 400 pages in all.",
    ],
    [some({}, { pages: 400 }), "You read 400 pages."],
    [some({ audiobook: 2 }), "You listened to 2 audiobooks."],
    [
      some({ audiobook: 2 }, { time: 10 * hour }),
      "You listened to 2 audiobooks for 10 hours.",
    ],
    [
      some({}, { time: hour / 3 }),
      "You listened to audiobooks for 20 minutes.",
    ],
    [
      some({ ebook: 1, audiobook: 2 }),
      "You read 1 e-book and listened to 2 audiobooks.",
    ],
    [
      some({ ebook: 1 }, { time: 1.5 * hour }),
      "You read 1 e-book and listened to audiobooks for 1.5 hours.",
    ],
    [
      some({ ebook: 1, audiobook: 2 }, { pages: 300 }),
      "You read 1 e-book, 300 pages in all, and listened to 2 audiobooks.",
    ],
  ])("leaves out what has no number: %#", (amounts, text) => {
    expect(textOf(amounts)).toBe(text);
  });

  it("calls books without a type books, and others beside those with one", () => {
    expect(textOf(some({ unknown: 12 }))).toBe("You read 12 books.");
    expect(textOf(some({ print: 3, unknown: 2 }))).toBe(
      "You read 3 printed books and 2 other books.",
    );
  });

  it("says nothing of nothing", () => {
    expect(textOf(nothing)).toBe("");
  });
});
