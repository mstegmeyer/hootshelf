import { describe, expect, it } from "vitest";
import { extractIsbn, extractIsbns, isbn10Of, normalizeIsbn } from "./isbn.ts";

describe("normalizeIsbn", () => {
  it("accepts ISBN-13 with or without hyphens and spaces", () => {
    expect(normalizeIsbn("9783257229530")).toBe("9783257229530");
    expect(normalizeIsbn("978-3-257-22953-0")).toBe("9783257229530");
    expect(normalizeIsbn(" 978 3 257 22953 0 ")).toBe("9783257229530");
    expect(normalizeIsbn(" 979 10 90636 07 1 ")).toBe("9791090636071");
  });

  it("converts ISBN-10 to ISBN-13", () => {
    expect(normalizeIsbn("3-257-22953-4")).toBe("9783257229530");
    expect(normalizeIsbn("0-15-600131-4")).toBe("9780156001311");
    expect(normalizeIsbn("054792822X")).toBe("9780547928227");
    expect(normalizeIsbn("054792822x")).toBe("9780547928227");
  });

  it("rejects wrong check digits and malformed input", () => {
    expect(normalizeIsbn("9783257229531")).toBeNull();
    expect(normalizeIsbn("3257229535")).toBeNull();
    expect(normalizeIsbn("0-15-600131-3")).toBeNull();
    expect(normalizeIsbn("4006381333931")).toBeNull(); // valid EAN, not an ISBN
    expect(normalizeIsbn("97832572295")).toBeNull();
    expect(normalizeIsbn("978325722953X")).toBeNull();
    expect(normalizeIsbn("ISBN 9783257229530")).toBeNull();
    expect(normalizeIsbn("abc")).toBeNull();
    expect(normalizeIsbn("")).toBeNull();
  });
});

describe("extractIsbn and extractIsbns", () => {
  it("finds ISBN-13 and ISBN-10 anywhere in plain text", () => {
    expect(extractIsbn("Check out Der Vorleser, ISBN 978-3-257-22953-0!")).toBe(
      "9783257229530",
    );
    expect(extractIsbn("ISBN-10: 3-257-22953-4 (paperback)")).toBe(
      "9783257229530",
    );
    expect(extractIsbn("The Hobbit 054792822X")).toBe("9780547928227");
  });

  it("extracts ISBNs from bookshop URLs including Amazon physical book links", () => {
    expect(
      extractIsbn(
        "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/3257229534/ref=sr_1_1",
      ),
    ).toBe("9783257229530");
    expect(
      extractIsbn("https://www.amazon.com/dp/054792822X?tag=example"),
    ).toBe("9780547928227");
    expect(
      extractIsbn("https://shop.example.org/book/9783257229530-der-vorleser"),
    ).toBe("9783257229530");
  });

  it("ignores non-ISBN IDs such as Thalia article IDs and Kindle ASINs", () => {
    expect(
      extractIsbn("https://www.thalia.de/shop/home/artikeldetails/A1063195462"),
    ).toBeNull();
    expect(extractIsbn("https://www.amazon.de/dp/B09XYZ1234")).toBeNull();
    expect(extractIsbn("Order #197832572295309")).toBeNull();
  });

  it("prefers ISBN-13 over ISBN-10 and deduplicates matches", () => {
    expect(
      extractIsbns(
        "Old 0-15-600131-4 and new 978-3-257-22953-0 and 3257229534",
      ),
    ).toEqual(["9783257229530", "9780156001311"]);
  });
});

describe("isbn10Of", () => {
  it("gives the ISBN-10 of an ISBN-13, also with the check digit X", () => {
    expect(isbn10Of("9782070360024")).toBe("2070360024");
    expect(isbn10Of("9780547928227")).toBe("054792822X");
  });

  it("gives null for 979, which has no ISBN-10", () => {
    expect(isbn10Of("9791095373384")).toBeNull();
  });
});
