import { describe, expect, it } from "vitest";
import {
  cleanBookQuery,
  extractBookFromHtml,
  extractUrl,
  parseSharedBook,
  titleFromUrl,
} from "./book-link.ts";

describe("extractUrl", () => {
  it("extracts http(s) URLs and strips trailing punctuation", () => {
    expect(
      extractUrl(
        "Look at https://www.thalia.de/shop/home/artikeldetails/A1063195462.",
      ),
    ).toBe("https://www.thalia.de/shop/home/artikeldetails/A1063195462");
    expect(extractUrl("(https://amzn.eu/d/abc123)")).toBe(
      "https://amzn.eu/d/abc123",
    );
    expect(extractUrl("No link here")).toBeNull();
  });
});

describe("cleanBookQuery", () => {
  it("strips bookshop suffixes and format noise", () => {
    expect(cleanBookQuery("Der Vorleser - Buch kaufen | Thalia")).toBe(
      "Der Vorleser",
    );
    expect(cleanBookQuery("The Name of the Wind: Amazon.de: Bücher")).toBe(
      "The Name of the Wind",
    );
    expect(cleanBookQuery("Dune (Taschenbuch) | Hugendubel")).toBe("Dune");
    expect(cleanBookQuery('"Der Vorleser" als eBook kaufen')).toBe(
      "Der Vorleser",
    );
    expect(
      cleanBookQuery(
        "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
      ),
    ).toBeNull();
  });

  it.each(["-", ": ", "“"])(
    "is not held up by a long run of '%s'",
    { timeout: 1000 },
    (run) => {
      const title = `Dune${run.repeat(100_000)}x`;
      expect(cleanBookQuery(title)).toMatch(/^Dune/);
    },
  );
});

describe("titleFromUrl", () => {
  it("extracts readable slugs from bookshop URLs and ignores opaque IDs", () => {
    expect(
      titleFromUrl(
        "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/B004H1T7YQ",
      ),
    ).toBe("Der Vorleser Bernhard Schlink");
    expect(
      titleFromUrl(
        "https://www.goodreads.com/book/show/186074.The_Name_of_the_Wind",
      ),
    ).toBe("The Name of the Wind");
    expect(
      titleFromUrl(
        "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
      ),
    ).toBeNull();
  });
});

describe("parseSharedBook", () => {
  it("extracts ISBN directly from Amazon physical book links", () => {
    expect(
      parseSharedBook({
        url: "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/3257229534/ref=sr_1_1",
      }),
    ).toEqual({
      isbn13: "9783257229530",
      url: "https://www.amazon.de/Der-Vorleser-Bernhard-Schlink/dp/3257229534/ref=sr_1_1",
      query: "Der Vorleser Bernhard Schlink",
    });
  });

  it("keeps URL and cleaned title for Thalia links without ISBN in the URL", () => {
    expect(
      parseSharedBook({
        text: "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
        title: "Der Vorleser | Thalia",
      }),
    ).toEqual({
      isbn13: null,
      url: "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
      query: "Der Vorleser",
    });
  });

  it("extracts ISBN from plain shared text", () => {
    expect(
      parseSharedBook({
        text: "Du musst das lesen: 978-3-257-22953-0",
      }),
    ).toEqual({
      isbn13: "9783257229530",
      url: null,
      query: "Du musst das lesen: 978-3-257-22953-0",
    });
  });
});

describe("extractBookFromHtml", () => {
  it("extracts ISBN and title+author from Schema.org JSON-LD (e.g. Thalia)", () => {
    const html = `
      <html>
        <head>
          <title>Der Vorleser online kaufen | Thalia</title>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Book",
              "name": "Der Vorleser",
              "author": { "@type": "Person", "name": "Bernhard Schlink" },
              "isbn": "978-3-257-22953-0"
            }
          </script>
        </head>
      </html>
    `;
    expect(
      extractBookFromHtml(
        html,
        "https://www.thalia.de/shop/home/artikeldetails/A1063195462",
      ),
    ).toEqual({
      isbn13: "9783257229530",
      query: "Der Vorleser Bernhard Schlink",
    });
  });

  it("extracts ISBN from OpenGraph meta tags", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="The Hobbit &amp; More | Goodreads" />
          <meta content="054792822X" property="book:isbn" />
        </head>
      </html>
    `;
    expect(extractBookFromHtml(html)).toEqual({
      isbn13: "9780547928227",
      query: "The Hobbit & More",
    });
  });

  it("extracts labelled ISBNs from inline product data or text", () => {
    const html = `
      <html>
        <head><title>Dune - Amazon.de: Bücher</title></head>
        <body>
          <script>window.__DATA__ = {"gtin13":"9783257229530"};</script>
        </body>
      </html>
    `;
    expect(extractBookFromHtml(html)).toEqual({
      isbn13: "9783257229530",
      query: "Dune",
    });
  });

  it("falls back to cleaned HTML title or URL slug when no ISBN is present", () => {
    const html = `<html><head><title>Klara and the Sun | Waterstones</title></head></html>`;
    expect(extractBookFromHtml(html)).toEqual({
      isbn13: null,
      query: "Klara and the Sun",
    });
    expect(
      extractBookFromHtml(
        "<html><body>Access Denied</body></html>",
        "https://www.amazon.de/Klara-und-die-Sonne/dp/B08XYZ1234",
      ),
    ).toEqual({
      isbn13: null,
      query: "Klara und die Sonne",
    });
  });

  it("compares a very long title and author in no time", () => {
    const book = {
      "@type": "Book",
      name: "a".repeat(400_000),
      author: `ab${"a".repeat(50_000)}`,
    };
    const start = performance.now();
    extractBookFromHtml(
      `<script type="application/ld+json">${JSON.stringify(book)}</script>`,
    );
    expect(performance.now() - start).toBeLessThan(500);
  });
});
