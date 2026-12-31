import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  buildEpub,
  epubWithEntries,
  epubWithSharedEntry,
  image,
  zipBombEpub,
} from "../../test/epub.ts";
import {
  EpubError,
  maxEntries,
  maxUnpackedBytes,
  readEpub,
  readOpf,
  writeEpub,
  xpointerAt,
} from "./epub.ts";

/** The local file header of the first ZIP entry. */
function firstEntry(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const nameLength = view.getUint16(26, true);
  return {
    signature: view.getUint32(0, true),
    flags: view.getUint16(6, true),
    method: view.getUint16(8, true),
    extraLength: view.getUint16(28, true),
    name: strFromU8(bytes.subarray(30, 30 + nameLength)),
    content: strFromU8(bytes.subarray(30 + nameLength, 30 + nameLength + 20)),
  };
}

function expectValidContainer(bytes: Uint8Array) {
  expect(firstEntry(bytes)).toEqual({
    signature: 0x04034b50,
    flags: 0,
    method: 0,
    extraLength: 0,
    name: "mimetype",
    content: "application/epub+zip",
  });
}

describe.each([2, 3] as const)("EPUB %i", (version) => {
  it("reads title, authors, language, ISBN, description, year, series and cover", async () => {
    const cover = await image("png");
    const meta = readEpub(
      buildEpub({
        version,
        title: "The Name of the Rose",
        authors: ["Umberto Eco"],
        others: ["William Weaver"],
        isbn: "978-0-15-600131-1",
        language: "en",
        description: "<p>A <b>monastery</b> mystery.</p>",
        date: "1983-01-01",
        subjects: ["Crime & Mystery", "Historical Fiction"],
        series: { name: "Monasteries", position: "2.5" },
        cover: { data: cover, type: "image/png" },
      }),
    );
    expect(meta).toEqual({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
      language: "en",
      isbns: ["9780156001311"],
      description: "A monastery mystery.",
      publishedYear: 1983,
      categories: ["Crime & Mystery", "Historical Fiction"],
      series: { name: "Monasteries", position: 2.5 },
      cover,
      isProtected: false,
      characters: 17,
      printedIsbns: [],
    });
  });

  it("writes title, authors and cover and reads them again", async () => {
    const original = buildEpub({
      version,
      title: "Old title",
      authors: ["Someone Else"],
      others: ["William Weaver"],
      cover: { data: await image("png"), type: "image/png" },
    });
    const jpeg = await image("jpeg", "#1f6b52");

    const written = writeEpub(original, {
      title: "Der Name der Rose",
      authors: ["Umberto Eco", "Burkhart Kroeber"],
      cover: jpeg,
    });

    const meta = readEpub(written);
    expect(meta.title).toBe("Der Name der Rose");
    expect(meta.authors).toEqual(["Umberto Eco", "Burkhart Kroeber"]);
    expect(meta.cover).toEqual(jpeg);
    expectValidContainer(written);

    const files = unzipSync(written);
    const opf = strFromU8(files["OEBPS/content.opf"] as Uint8Array);
    // Other metadata, creators and resources are kept.
    expect(opf).toContain("Kept Publisher");
    expect(opf).toContain("William Weaver");
    expect(opf).not.toContain("Someone Else");
    expect(files["OEBPS/images/cover.png"]).toBeDefined();
    expect(
      strFromU8(files["OEBPS/text/chapter.xhtml"] as Uint8Array),
    ).toContain("Once upon a time.");
    expect(Object.keys(files)).toEqual([
      "mimetype",
      "META-INF/container.xml",
      "OEBPS/content.opf",
      "OEBPS/text/chapter.xhtml",
      "OEBPS/fonts/serif.otf",
      "OEBPS/images/cover.png",
      "OEBPS/hootshelf-cover.jpg",
    ]);
  });
});

it("replaces a JPEG cover in place", async () => {
  const original = buildEpub({
    title: "Dune",
    cover: { data: await image("jpeg"), type: "image/jpeg" },
  });
  const jpeg = await image("jpeg", "#2e4a62");
  const written = writeEpub(original, {
    title: "Dune",
    authors: ["Frank Herbert"],
    cover: jpeg,
  });
  expect(unzipSync(written)["OEBPS/images/cover.jpg"]).toEqual(jpeg);
  expect(Object.keys(unzipSync(written))).not.toContain(
    "OEBPS/hootshelf-cover.jpg",
  );
});

it("adds a cover to a book without one", async () => {
  const jpeg = await image("jpeg");
  const written = writeEpub(buildEpub({ version: 2, title: "Momo" }), {
    title: "Momo",
    authors: ["Michael Ende"],
    cover: jpeg,
  });
  const cover = readEpub(written).cover;
  expect(cover).toEqual(jpeg);
  expect((await sharp(cover as Uint8Array).metadata()).format).toBe("jpeg");
});

it("fixes a mimetype entry that is not first or is compressed", () => {
  const { mimetype, ...rest } = unzipSync(buildEpub({ title: "A" }));
  const sloppy = zipSync({
    ...rest,
    mimetype: [mimetype as Uint8Array, { level: 9 }],
  });
  expect(firstEntry(sloppy).name).not.toBe("mimetype");

  const written = writeEpub(sloppy, { title: "B", authors: [] });
  expectValidContainer(written);
  expect(readEpub(written).title).toBe("B");
});

it("does not mistake obfuscated fonts for copy protection", () => {
  const epub = buildEpub({ title: "Fonts", encryption: "fonts" });
  expect(readEpub(epub).isProtected).toBe(false);
  expect(() => writeEpub(epub, { title: "Fonts", authors: [] })).not.toThrow();
});

it("recognises copy protection and refuses to write", async () => {
  const epub = buildEpub({
    title: "Locked",
    authors: ["A. Author"],
    cover: { data: await image("jpeg"), type: "image/jpeg" },
    encryption: "drm",
  });
  const meta = readEpub(epub);
  expect(meta).toMatchObject({
    title: "Locked",
    authors: ["A. Author"],
    isProtected: true,
  });
  expect(meta.cover).not.toBeNull();
  expect(() => writeEpub(epub, { title: "X", authors: [] })).toThrow(EpubError);
});

it("refuses a file that is no EPUB", () => {
  expect(() => readEpub(new TextEncoder().encode("%PDF-1.4"))).toThrow(
    EpubError,
  );
});

describe("ZIP bombs", () => {
  it("reads an EPUB within the limits", () => {
    expect(readEpub(epubWithEntries("Fine", 10)).title).toBe("Fine");
    const unpacksWithin = zipBombEpub("Fine", 8 * 1024 * 1024);
    expect(readEpub(unpacksWithin).title).toBe("Fine");
  });

  it("refuses an EPUB with too many entries", () => {
    const epub = epubWithEntries("Many", maxEntries);
    expect(() => readEpub(epub)).toThrow(`More than ${maxEntries} entries`);
  });

  it("refuses an EPUB that unpacks to too many bytes, before inflating it", () => {
    const epub = zipBombEpub("Bomb", maxUnpackedBytes + 1024 * 1024);
    expect(epub.length).toBeLessThan(1024 * 1024);
    expect(() => readEpub(epub)).toThrow("Too large when unpacked");
  });

  it("refuses an EPUB whose entries share their bytes", () => {
    const megabyte = 1024 * 1024;
    expect(readEpub(epubWithSharedEntry("Fine", megabyte, 1)).title).toBe(
      "Fine",
    );
    const epub = epubWithSharedEntry("Shared", megabyte, 3);
    expect(() => readEpub(epub)).toThrow("Entries larger than the file");
  });
});

describe("ISBNs printed in the text", () => {
  const printed = (text: string) =>
    readEpub(buildEpub({ isbn: "9780140328721", text })).printedIsbns;

  it("are those after the word ISBN, in reading order", () => {
    expect(
      printed(
        "<p>ISBN 978-3-257-22953-0 (Print)</p><p>eISBN: <b>9780547928227</b></p>",
      ),
    ).toEqual(["9783257229530", "9780547928227"]);
  });

  it("may be an ISBN-10, or set with special dashes and spaces", () => {
    expect(printed("<p>ISBN-10: 3-257-22953-4</p>")).toEqual(["9783257229530"]);
    expect(
      printed("<p>ISBN\u00a0978\u20113\u2011257\u201322953\u20130</p>"),
    ).toEqual(["9783257229530"]);
    expect(
      printed("<p>ISBN&nbsp;978&#8209;3&#8209;257&#8209;22953&#8209;0</p>"),
    ).toEqual(["9783257229530"]);
  });

  it("are no other numbers, and each counts once", () => {
    expect(printed("<p>Call 9783257229530 today</p>")).toEqual([]);
    expect(printed("<p>ISBN 978-3-257-22953-1</p>")).toEqual([]);
    expect(
      printed("<p>ISBN 9783257229530</p><p>ISBN 3-257-22953-4</p>"),
    ).toEqual(["9783257229530"]);
  });

  it("are unknown in a copy-protected file", () => {
    const text = "<p>ISBN 9783257229530</p>";
    expect(
      readEpub(buildEpub({ text, encryption: "drm" })).printedIsbns,
    ).toEqual([]);
  });
});

it("counts the characters of the text, without markup or the head", () => {
  const text = `<h1>One</h1><p>${"a".repeat(2990)}</p>`;
  expect(readEpub(buildEpub({ text })).characters).toBe(2994); // "One " + 2990
});

it("has no count for a copy-protected EPUB", () => {
  expect(readEpub(buildEpub({ encryption: "drm" })).characters).toBeNull();
  expect(readEpub(buildEpub({ encryption: "fonts" })).characters).toBe(17);
});

it("counts text that is not well-formed XHTML", () => {
  expect(
    readEpub(buildEpub({ text: "<p>unclosed <br> text" })).characters,
  ).toBe(13);
});

it("counts a chapter whose head is not closed", () => {
  const files = unzipSync(buildEpub());
  files["OEBPS/text/chapter.xhtml"] = strToU8(
    "<html><head><title>One</title><body><p>Hello</p></body></html>",
  );
  expect(readEpub(zipSync(files)).characters).toBe(5);
});

it("skips spine entries that have no file", () => {
  expect(readEpub(buildEpub({ spine: ["missing"] })).characters).toBe(17);
});

it("skips a spine entry whose href is not a valid URL path", () => {
  const epub = buildEpub({ spineHrefs: ["bad%zz.xhtml"] });
  expect(() => readEpub(epub)).not.toThrow();
  expect(readEpub(epub).characters).toBe(17);
});

it("leaves out scripts and styles", () => {
  const text =
    "<script>var x = 1;</script><p>Hello</p><style>p { color: red }</style>";
  expect(readEpub(buildEpub({ text })).characters).toBe(5);
});

it("counts the text after a script that closes itself", () => {
  const text = '<script src="a.js"/><p>Hello</p><script>var x = 1;</script>';
  expect(readEpub(buildEpub({ text })).characters).toBe(5);
});

it.each([
  ["<", 100_005],
  ["<script>", 5],
])(
  "is not held up by a chapter with a long run of '%s'",
  { timeout: 1000 },
  (run, characters) => {
    const files = unzipSync(buildEpub());
    files["OEBPS/text/chapter.xhtml"] = strToU8(`Hello${run.repeat(100_000)}`);
    expect(readEpub(zipSync(files)).characters).toBe(characters);
  },
);

it("is not held up by a description with a long run of '<'", {
  timeout: 1000,
}, () => {
  const description = "<".repeat(100_000);
  expect(readEpub(buildEpub({ description })).description).toBe(
    description.slice(0, 10_000),
  );
});

it("throws EpubError instead of URIError for a malformed cover href", () => {
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Broken Cover</dc:title>
  </metadata>
  <manifest>
    <item id="cov" href="bad%zz.jpg" media-type="image/jpeg" properties="cover-image"/>
  </manifest>
  <spine/>
</package>`;
  const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
  const epub = zipSync({
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(container),
    "OEBPS/content.opf": strToU8(opf),
  });
  expect(() => readEpub(epub)).toThrow(EpubError);
});

describe("Calibre's metadata.opf", () => {
  const opf = (metadata: string) =>
    strToU8(`<?xml version='1.0' encoding='utf-8'?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uuid_id" version="2.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
${metadata}
</metadata>
<guide><reference type="cover" title="Cover" href="cover.jpg"/></guide>
</package>`);

  it("reads title, authors, ISBN, series and language", () => {
    expect(
      readOpf(
        opf(`<dc:identifier opf:scheme="calibre" id="calibre_id">12</dc:identifier>
<dc:identifier opf:scheme="uuid" id="uuid_id">0f4b4d4e-1b1a-4c1e-9b0e-7a1c2d3e4f50</dc:identifier>
<dc:title>The Fellowship of the Ring</dc:title>
<dc:creator opf:file-as="Tolkien, J. R. R." opf:role="aut">J. R. R. Tolkien</dc:creator>
<dc:contributor opf:file-as="calibre" opf:role="bkp">calibre (7.0.0) [https://calibre-ebook.com]</dc:contributor>
<dc:date>0101-01-01T00:00:00+00:00</dc:date>
<dc:description>&lt;p&gt;The first part.&lt;/p&gt;</dc:description>
<dc:identifier opf:scheme="ISBN">9780261103573</dc:identifier>
<dc:language>eng</dc:language>
<dc:subject>Fantasy</dc:subject>
<meta name="calibre:series" content="The Lord of the Rings"/>
<meta name="calibre:series_index" content="1.0"/>
<meta name="calibre:title_sort" content="Fellowship of the Ring, The"/>`),
      ),
    ).toEqual({
      title: "The Fellowship of the Ring",
      authors: ["J. R. R. Tolkien"],
      language: "en",
      isbns: ["9780261103573"],
      description: "The first part.",
      publishedYear: null,
      categories: ["Fantasy"],
      series: { name: "The Lord of the Rings", position: 1 },
    });
  });

  it("leaves out a series position that is no number", () => {
    expect(
      readOpf(
        opf(`<dc:title>A</dc:title>
<meta name="calibre:series" content="S"/>
<meta name="calibre:series_index" content="first"/>`),
      ).series,
    ).toEqual({ name: "S", position: null });
  });

  it("refuses a file without metadata", () => {
    expect(() => readOpf(strToU8("<package/>"))).toThrow(EpubError);
    expect(() => readOpf(strToU8("not xml at all <"))).toThrow(EpubError);
  });
});

/** crengine's XPointers: `DocFragment[n]` is the n-th file of the spine. */
describe("the XPointer at a share of the book", () => {
  const paragraphs = (count: number) =>
    "<p>Once upon a time.</p>".repeat(count);
  const book = (...bodies: string[]) =>
    buildEpub({
      chapters: bodies.map((body, i) => ({
        href: `text/${i}.xhtml`,
        title: `${i}`,
        body,
      })),
    });

  it("names the paragraph the share falls in", () => {
    const epub = book(paragraphs(10), paragraphs(10));
    expect(xpointerAt(epub, 0.33)).toBe("/body/DocFragment[1]/body/p[7]");
    expect(xpointerAt(epub, 0.83)).toBe("/body/DocFragment[2]/body/p[7]");
    expect(xpointerAt(epub, 1)).toBe("/body/DocFragment[2]/body/p[10]");
  });

  it("follows nested blocks", () => {
    const epub = book(
      `<h1>One</h1><div class="a"><section>${paragraphs(4)}</section></div>`,
    );
    expect(xpointerAt(epub, 0.9)).toBe(
      "/body/DocFragment[1]/body/div/section/p[4]",
    );
  });

  // crengine wraps text beside blocks in elements of its own, and a path
  // that skips one of them does not resolve.
  it("stops where text and elements mix", () => {
    const epub = book(`<div>Loose words.${paragraphs(4)}</div>`);
    expect(xpointerAt(epub, 0.9)).toBe("/body/DocFragment[1]/body/div");
  });

  it("does not go into a paragraph or a table", () => {
    const epub = book("<table><tr><td>Once upon a time.</td></tr></table>");
    expect(xpointerAt(epub, 0.5)).toBe("/body/DocFragment[1]/body/table");
  });

  it("finds none in a copy-protected or unreadable file", () => {
    expect(xpointerAt(buildEpub({ encryption: "drm" }), 0.5)).toBeNull();
    expect(() => xpointerAt(new Uint8Array(3), 0.5)).toThrow(EpubError);
  });
});
