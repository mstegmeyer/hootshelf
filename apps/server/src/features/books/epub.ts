import { posix } from "node:path";
import {
  type EpubPlace,
  extractIsbns,
  fileMarks,
  findQuote,
  isSamePassage,
  normalizeIsbn,
  quoteFinder,
  totalAt,
} from "@hootshelf/core";
import {
  DOMParser,
  type Document,
  type Element,
  XMLSerializer,
} from "@xmldom/xmldom";
import { strFromU8, strToU8, unzipSync, type Zippable, zipSync } from "fflate";
import { languageOf, yearOf } from "../metadata/source.ts";
import { authorsOf, bookLimits, cut } from "./limits.ts";

// EPUB 3.3 (https://www.w3.org/TR/epub-33/), which also covers EPUB 2 files
// for everything read and written here.

const ns = {
  container: "urn:oasis:names:tc:opendocument:xmlns:container",
  opf: "http://www.idpf.org/2007/opf",
  dc: "http://purl.org/dc/elements/1.1/",
  enc: "http://www.w3.org/2001/04/xmlenc#",
};

// Embedded fonts may be obfuscated (EPUB 3.3, 4.4; Adobe's older scheme does
// the same). That is not copy protection: everything else stays readable.
const fontObfuscation = [
  "http://www.idpf.org/2008/embedding",
  "http://ns.adobe.com/pdf/enc#RC",
];

export class EpubError extends Error {}

export type EpubMetadata = {
  title: string | null;
  authors: string[];
  language: string | null;
  isbns: string[];
  description: string | null;
  publishedYear: number | null;
  /** Subjects: a shop's or publisher's, or the tags given in Calibre. */
  categories: string[];
  series: { name: string; position: number | null } | null;
  cover: Uint8Array | null;
  isProtected: boolean;
  /** Characters of text in the reading order; null when copy-protected. */
  characters: number | null;
  /**
   * ISBNs printed in the text after the word ISBN, in reading order. Often the
   * book's own, but also those of others it advertises.
   */
  printedIsbns: string[];
};

type Entry = { data: Uint8Array; stored: boolean };

type Epub = {
  entries: Map<string, Entry>;
  opfPath: string;
  opf: Document;
  /** Resources listed in encryption.xml, by their path in the container. */
  encrypted: Set<string>;
  isProtected: boolean;
};

const parseXml = (data: Uint8Array, type = "text/xml") =>
  new DOMParser().parseFromString(strFromU8(data).replace(/^﻿/, ""), type);

const elements = (
  parent: Document | Element,
  namespace: string,
  name: string,
) => [...parent.getElementsByTagNameNS(namespace, name)];

const textOf = (element: Element | undefined) =>
  element?.textContent?.replace(/\s+/g, " ").trim() || null;

/** Most entries an EPUB may hold; real books have a few hundred. */
export const maxEntries = 5000;
/** Most bytes an EPUB's entries may hold unpacked together. */
export const maxUnpackedBytes = 500 * 1024 * 1024;

function open(bytes: Uint8Array): Epub {
  const stored = new Set<string>();
  let files: Record<string, Uint8Array>;
  let count = 0;
  let packed = 0;
  let unpacked = 0;
  try {
    files = unzipSync(bytes, {
      // Runs before each entry is unpacked. fflate allocates the size that the
      // header gives for an inflated entry, the packed one for a stored entry.
      filter: (file) => {
        count += 1;
        packed += file.size;
        unpacked += Math.max(file.size, file.originalSize);
        if (count > maxEntries) {
          throw new EpubError(`More than ${maxEntries} entries`);
        }
        // Only entries that share their bytes add up to more.
        if (packed > bytes.length) {
          throw new EpubError("Entries larger than the file");
        }
        if (unpacked > maxUnpackedBytes) {
          throw new EpubError("Too large when unpacked");
        }
        if (file.compression === 0) stored.add(file.name);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof EpubError) throw error;
    throw new EpubError("Not a ZIP file");
  }
  const entries = new Map(
    Object.entries(files).map(([name, data]) => [
      name,
      { data, stored: stored.has(name) },
    ]),
  );

  try {
    const container = entries.get("META-INF/container.xml");
    if (!container) throw new EpubError("No META-INF/container.xml");
    const opfPath = elements(parseXml(container.data), ns.container, "rootfile")
      .find(
        (rootfile) =>
          (rootfile.getAttribute("media-type") ??
            "application/oebps-package+xml") ===
          "application/oebps-package+xml",
      )
      ?.getAttribute("full-path");
    const opfEntry = opfPath ? entries.get(opfPath) : undefined;
    if (!opfPath || !opfEntry) throw new EpubError("No package document");
    const opf = parseXml(opfEntry.data);
    if (!elements(opf, ns.opf, "metadata")[0]) {
      throw new EpubError("No metadata in the package document");
    }

    const encrypted = new Set<string>();
    let isProtected = false;
    const encryption = entries.get("META-INF/encryption.xml");
    if (encryption) {
      for (const data of elements(
        parseXml(encryption.data),
        ns.enc,
        "EncryptedData",
      )) {
        const algorithm = elements(
          data,
          ns.enc,
          "EncryptionMethod",
        )[0]?.getAttribute("Algorithm");
        if (!algorithm || !fontObfuscation.includes(algorithm)) {
          isProtected = true;
        }
        const uri = elements(data, ns.enc, "CipherReference")[0]?.getAttribute(
          "URI",
        );
        if (uri) encrypted.add(posix.normalize(decodeURIComponent(uri)));
      }
    }
    return { entries, opfPath, opf, encrypted, isProtected };
  } catch (error) {
    if (error instanceof EpubError) throw error;
    throw new EpubError(`Unreadable EPUB: ${(error as Error).message}`);
  }
}

const metadataOf = (opf: Document) =>
  elements(opf, ns.opf, "metadata")[0] as Element;

/** EPUB 2 marks the role with opf:role, EPUB 3 with a refining meta. */
function isAuthor(creator: Element, metas: Element[]) {
  const id = creator.getAttribute("id");
  const role =
    creator.getAttributeNS(ns.opf, "role") ||
    metas.find(
      (meta) =>
        id &&
        meta.getAttribute("refines") === `#${id}` &&
        meta.getAttribute("property") === "role",
    )?.textContent;
  return !role || role.trim() === "aut";
}

/** The manifest item of the cover image, by EPUB 3 property or EPUB 2 meta. */
function coverItem(opf: Document) {
  const items = elements(opf, ns.opf, "item");
  const byProperty = items.find((item) =>
    (item.getAttribute("properties") ?? "")
      .split(/\s+/)
      .includes("cover-image"),
  );
  if (byProperty) return byProperty;
  const id = elements(opf, ns.opf, "meta")
    .find((meta) => meta.getAttribute("name") === "cover")
    ?.getAttribute("content");
  return items.find((item) => id && item.getAttribute("id") === id);
}

function resolve(epub: Epub, href: string) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(href);
  } catch {
    throw new EpubError(`Invalid path in package document: ${href}`);
  }
  return posix.normalize(posix.join(posix.dirname(epub.opfPath), decoded));
}

/**
 * An element left open hides the text up to the body or the end, and a tag
 * ends before the next `<`. Otherwise each of many open ones would search the
 * whole rest.
 */
const hiddenElements =
  /<(head|script|style)\b(?:[^<>]*\/>|[\s\S]*?(?:<\/\1\s*>|(?=<body\b)|$))/gi;
export const withoutTags = (markup: string) =>
  markup
    .replace(/<[^<>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** How far behind the word ISBN one is looked for: "ISBN (Paperback): 978…". */
const isbnReach = 60;

function isbnsPrintedIn(text: string) {
  const plain = text
    .replace(/&(?:nbsp|#160|#xa0);/gi, " ")
    .replace(/&(?:ndash|#82(?:08|09|11)|#x201[013]);|[\u2010-\u2015]/gi, "-");
  return plain
    .split(/isbn/i)
    .slice(1)
    .flatMap((after) => extractIsbns(after.slice(0, isbnReach)));
}

/**
 * Reads with text operations rather than the XML parser, so chapters that
 * are not well-formed still count.
 */
function readText(epub: Epub) {
  const manifest = new Map(
    elements(epub.opf, ns.opf, "item").map((item) => [
      item.getAttribute("id"),
      item.getAttribute("href"),
    ]),
  );
  let characters = 0;
  const printedIsbns = new Set<string>();
  for (const itemref of elements(epub.opf, ns.opf, "itemref")) {
    const href = manifest.get(itemref.getAttribute("idref"));
    let entry: Entry | undefined;
    try {
      entry = href ? epub.entries.get(resolve(epub, href)) : undefined;
    } catch {
      continue;
    }
    if (!entry) continue;
    const text = withoutTags(
      strFromU8(entry.data).replace(hiddenElements, " "),
    );
    characters += text.length;
    for (const isbn of isbnsPrintedIn(text)) printedIsbns.add(isbn);
  }
  return { characters, printedIsbns: [...printedIsbns] };
}

/** Elements an XPointer may lead into. */
const blockElements = new Set(
  "body section article aside main header footer nav div blockquote figure ul ol li p h1 h2 h3 h4 h5 h6".split(
    " ",
  ),
);
const holdingBlocks = new Set(
  "body section article aside main header footer nav div blockquote figure ul ol li".split(
    " ",
  ),
);

const textLength = (node: { textContent: string | null }) =>
  node.textContent?.replace(/\s+/g, " ").trim().length ?? 0;

/** The path to the block `offset` characters into `body`. */
function pathAt(body: Element, offset: number) {
  let node = body;
  let path = "/body";
  let left = offset;
  while (holdingBlocks.has(node.localName ?? "")) {
    const children = [...node.childNodes];
    // crengine wraps text beside elements in elements of its own, which a
    // path cannot tell apart.
    if (children.some((child) => child.nodeType === 3 && textLength(child))) {
      break;
    }
    const blocks = children.filter(
      (child) => child.nodeType === 1,
    ) as Element[];
    let next: Element | undefined;
    for (const child of blocks) {
      const length = textLength(child);
      if (!length) continue;
      next = child;
      if (left < length) break;
      left -= length;
    }
    if (
      !next ||
      (!blockElements.has(next.localName ?? "") && next.localName !== "table")
    ) {
      break;
    }
    const same = blocks.filter((child) => child.localName === next.localName);
    path += `/${next.localName}`;
    if (same.length > 1) path += `[${same.indexOf(next) + 1}]`;
    node = next;
  }
  return path;
}

/**
 * crengine's XPointer, as KOReader takes it, for the place `fraction` of the
 * way into the book, counted as `totalAt` in core does: by the size of the
 * spine's files, and by text within one. Null when the file cannot tell.
 */
export function xpointerAt(bytes: Uint8Array, fraction: number) {
  const epub = open(bytes);
  if (epub.isProtected) return null;
  const manifest = new Map(
    elements(epub.opf, ns.opf, "item").map((item) => [
      item.getAttribute("id"),
      item,
    ]),
  );
  const files = elements(epub.opf, ns.opf, "itemref").flatMap((itemref) => {
    const item = manifest.get(itemref.getAttribute("idref"));
    const href = item?.getAttribute("href");
    if (item?.getAttribute("media-type") !== "application/xhtml+xml") return [];
    const entry = href ? epub.entries.get(resolve(epub, href)) : undefined;
    if (!entry) return [];
    const linear = itemref.getAttribute("linear") !== "no";
    return [{ data: entry.data, size: linear ? entry.data.length : 0 }];
  });

  const readable = files
    .map((file, i) => ({ ...file, fragment: i + 1 }))
    .filter((file) => file.size);
  let left = fraction * readable.reduce((sum, file) => sum + file.size, 0);
  let file = readable.shift();
  while (file && left >= file.size && readable.length) {
    left -= file.size;
    file = readable.shift();
  }
  if (!file) return null;

  const start = `/body/DocFragment[${file.fragment}]`;
  try {
    const body = parseXml(
      file.data,
      "application/xhtml+xml",
    ).getElementsByTagName("body")[0];
    if (!body) return `${start}/body`;
    const share = Math.min(1, left / file.size);
    const offset = Math.min(textLength(body) - 1, share * textLength(body));
    return start + pathAt(body as unknown as Element, offset);
  } catch {
    return `${start}/body`;
  }
}

/**
 * Each chapter of the reading order with its path, what it weighs in the page
 * count and its body's text, as a reader's `textContent` has it; of a chapter
 * that is not well-formed, what is left without its tags.
 */
function chaptersOf(epub: Epub) {
  const manifest = new Map(
    elements(epub.opf, ns.opf, "item").map((item) => [
      item.getAttribute("id"),
      item.getAttribute("href"),
    ]),
  );
  return elements(epub.opf, ns.opf, "itemref").flatMap((itemref) => {
    const href = manifest.get(itemref.getAttribute("idref"));
    if (!href) return [];
    let path: string;
    try {
      path = resolve(epub, href);
    } catch {
      return [];
    }
    const data = epub.entries.get(path)?.data;
    if (!data) return [];
    let body: string | null | undefined;
    try {
      body = parseXml(data).getElementsByTagName("body")[0]?.textContent;
    } catch {
      body = null;
    }
    const text =
      body ?? withoutTags(strFromU8(data).replace(hiddenElements, " "));
    const size = itemref.getAttribute("linear") === "no" ? 0 : data.length;
    return [{ path, size, text }];
  });
}

const marksOf = (chapters: { path: string; size: number }[]) =>
  fileMarks(
    chapters.map(({ path, size }) => ({ href: encodeURI(path), size })),
  );

const decoded = (href: string) => {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
};

/** A place to look up; a highlight's short passage needs its surroundings too. */
export type SoughtPlace = EpubPlace & { isHighlight?: boolean };

/**
 * Where the places of another edition of the book are in this file, by their
 * text: null for one that is not in it, and for all of a copy-protected file.
 * A passage found more than once is taken by the text around it, then in the
 * chapter it was in, then nearest to where it was in the book.
 */
export function findPlaces(
  bytes: Uint8Array,
  places: SoughtPlace[],
): (EpubPlace | null)[] {
  const epub = open(bytes);
  if (epub.isProtected) return places.map(() => null);
  const chapters = chaptersOf(epub).map((chapter) => ({
    ...chapter,
    find: quoteFinder(chapter.text),
  }));
  const files = marksOf(chapters);
  return places.map(({ isHighlight, ...place }) => {
    let best: {
      score: number;
      same: boolean;
      distance: number;
      at: EpubPlace;
    } | null = null;
    for (const { path, text, find } of chapters) {
      const found = find(place.text);
      if (found && (!isHighlight || isSamePassage(place.text, found.score))) {
        const same = decoded(place.href) === path;
        const href = encodeURI(path);
        const progression = found.start / text.length;
        const totalProgression = totalAt(files, href, progression) ?? 0;
        const distance = Math.abs(
          totalProgression - (place.locations.totalProgression ?? 0),
        );
        if (
          !best ||
          found.score > best.score ||
          (found.score === best.score &&
            (Number(same) > Number(best.same) ||
              (same === best.same && distance < best.distance)))
        ) {
          const at = {
            ...place,
            href,
            locations: { progression, totalProgression, byText: true },
          };
          best = { score: found.score, same, distance, at };
        }
      }
    }
    return best?.at ?? null;
  });
}

/**
 * Places in this very file whose app counted them by its screen, counted by the
 * text: null for one whose chapter is not in the file, and for all of a
 * copy-protected one.
 */
export function countPlaces(
  bytes: Uint8Array,
  places: EpubPlace[],
): (EpubPlace | null)[] {
  const epub = open(bytes);
  if (epub.isProtected) return places.map(() => null);
  const chapters = chaptersOf(epub);
  const files = marksOf(chapters);
  return places.map((place) => {
    const chapter = chapters.find(({ path }) => path === decoded(place.href));
    if (!chapter) return null;
    const found = findQuote(chapter.text, place.text);
    const progression = found
      ? found.start / chapter.text.length
      : place.locations.progression;
    const totalProgression = totalAt(files, place.href, progression) ?? 0;
    return {
      ...place,
      locations: { progression, totalProgression, byText: true },
    };
  });
}

/** What a package document says about the book, apart from the cover. */
export type PackageMetadata = Omit<
  EpubMetadata,
  "cover" | "isProtected" | "characters" | "printedIsbns"
>;

/** A series position as written, when it is one the library takes. */
function positionOf(text: string | null | undefined) {
  if (!text?.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 && value <= 10_000 ? value : null;
}

/**
 * The series by Calibre's metas, which it also writes into EPUBs, else by an
 * EPUB 3 collection of type series (or of no type).
 */
function seriesOf(metas: Element[]): PackageMetadata["series"] {
  const named = (name: string) =>
    metas
      .find((meta) => meta.getAttribute("name") === name)
      ?.getAttribute("content")
      ?.replace(/\s+/g, " ")
      .trim();
  const calibre = cut(named("calibre:series"), bookLimits.seriesName);
  if (calibre) {
    return {
      name: calibre,
      position: positionOf(named("calibre:series_index")),
    };
  }
  const refining = (id: string | null, property: string) =>
    metas.find(
      (meta) =>
        id &&
        meta.getAttribute("refines") === `#${id}` &&
        meta.getAttribute("property") === property,
    )?.textContent;
  for (const collection of metas.filter(
    (meta) => meta.getAttribute("property") === "belongs-to-collection",
  )) {
    const id = collection.getAttribute("id");
    const type = refining(id, "collection-type")?.trim();
    const name = cut(textOf(collection), bookLimits.seriesName);
    if (!name || (type && type !== "series")) continue;
    return { name, position: positionOf(refining(id, "group-position")) };
  }
  return null;
}

/** Calibre writes the year 101 for a book without a date. */
const plausibleYear = (year: number | null) =>
  year !== null && year >= 1000 ? year : null;

function packageMetadata(opf: Document): PackageMetadata {
  const metadata = metadataOf(opf);
  const dc = (name: string) => elements(metadata, ns.dc, name);
  const metas = elements(metadata, ns.opf, "meta");

  const isbns = dc("identifier")
    .map((identifier) =>
      normalizeIsbn(
        (identifier.textContent ?? "").trim().replace(/^(urn:)?isbn:/i, ""),
      ),
    )
    .filter((isbn) => isbn !== null);

  return {
    title: cut(textOf(dc("title")[0]), bookLimits.title) ?? null,
    authors: authorsOf(
      dc("creator")
        .filter((creator) => isAuthor(creator, metas))
        .map((creator) => textOf(creator))
        .filter((name) => name !== null),
    ),
    language: languageOf(textOf(dc("language")[0]) ?? undefined),
    isbns: [...new Set(isbns)],
    // Shops often put HTML into the description.
    description:
      cut(
        withoutTags(textOf(dc("description")[0]) ?? ""),
        bookLimits.description,
      ) ?? null,
    publishedYear: plausibleYear(yearOf(textOf(dc("date")[0]) ?? undefined)),
    categories: dc("subject")
      .map((subject) => textOf(subject))
      .filter((subject) => subject !== null),
    series: seriesOf(metas),
  };
}

/**
 * Reads a package document on its own, such as the `metadata.opf` Calibre
 * keeps beside a book's files.
 */
export function readOpf(bytes: Uint8Array): PackageMetadata {
  try {
    const opf = parseXml(bytes);
    if (!elements(opf, ns.opf, "metadata")[0]) {
      throw new EpubError("No metadata in the package document");
    }
    return packageMetadata(opf);
  } catch (error) {
    if (error instanceof EpubError) throw error;
    throw new EpubError(
      `Unreadable package document: ${(error as Error).message}`,
    );
  }
}

/** Reads what the package document says about the book. */
export function readEpub(bytes: Uint8Array): EpubMetadata {
  const epub = open(bytes);

  const item = coverItem(epub.opf);
  const href = item?.getAttribute("href");
  const coverPath = href ? resolve(epub, href) : undefined;
  const cover =
    coverPath &&
    item?.getAttribute("media-type")?.startsWith("image/") &&
    !epub.encrypted.has(coverPath)
      ? (epub.entries.get(coverPath)?.data ?? null)
      : null;

  return {
    ...packageMetadata(epub.opf),
    cover,
    isProtected: epub.isProtected,
    ...(epub.isProtected
      ? { characters: null, printedIsbns: [] }
      : readText(epub)),
  };
}

function uniqueName(
  taken: (name: string) => boolean,
  base: string,
  ext: string,
) {
  let name = `${base}${ext}`;
  for (let n = 2; taken(name); n++) name = `${base}-${n}${ext}`;
  return name;
}

/** Puts a JPEG into the EPUB and marks it as the cover image. */
function setCover(epub: Epub, jpeg: Uint8Array) {
  const opf = epub.opf;
  const current = coverItem(opf);
  const currentHref = current?.getAttribute("href");
  if (
    current &&
    currentHref &&
    current.getAttribute("media-type") === "image/jpeg" &&
    !epub.encrypted.has(resolve(epub, currentHref))
  ) {
    epub.entries.set(resolve(epub, currentHref), { data: jpeg, stored: false });
    return;
  }

  // The old image may be shown by a cover page, so it stays; only the
  // cover marking moves to the new one.
  const manifest = elements(opf, ns.opf, "manifest")[0];
  if (!manifest) throw new EpubError("No manifest in the package document");
  const ids = new Set(
    elements(opf, ns.opf, "item").map((item) => item.getAttribute("id")),
  );
  const id = uniqueName((name) => ids.has(name), "hootshelf-cover", "");
  const href = uniqueName(
    (name) => epub.entries.has(resolve(epub, name)),
    "hootshelf-cover",
    ".jpg",
  );
  const item = opf.createElementNS(
    ns.opf,
    manifest.prefix ? `${manifest.prefix}:item` : "item",
  );
  item.setAttribute("id", id);
  item.setAttribute("href", href);
  item.setAttribute("media-type", "image/jpeg");
  const version = opf.documentElement?.getAttribute("version") ?? "";
  if (version.startsWith("3")) {
    item.setAttribute("properties", "cover-image");
    if (current) {
      const rest = (current.getAttribute("properties") ?? "")
        .split(/\s+/)
        .filter((p) => p && p !== "cover-image");
      if (rest.length) current.setAttribute("properties", rest.join(" "));
      else current.removeAttribute("properties");
    }
  }
  manifest.appendChild(item);
  epub.entries.set(resolve(epub, href), { data: jpeg, stored: false });

  // EPUB 2 readers (and many EPUB 3 ones) look for this meta.
  const metadata = metadataOf(opf);
  let meta = elements(metadata, ns.opf, "meta").find(
    (m) => m.getAttribute("name") === "cover",
  );
  if (!meta) {
    meta = opf.createElementNS(
      ns.opf,
      metadata.prefix ? `${metadata.prefix}:meta` : "meta",
    );
    meta.setAttribute("name", "cover");
    metadata.appendChild(meta);
  }
  meta.setAttribute("content", id);
}

function setTitleAndAuthors(epub: Epub, title: string, authors: string[]) {
  const opf = epub.opf;
  const metadata = metadataOf(opf);
  const metas = elements(metadata, ns.opf, "meta");
  const prefix =
    elements(metadata, ns.dc, "title")[0]?.prefix ??
    elements(metadata, ns.dc, "identifier")[0]?.prefix ??
    "dc";

  let titleElement = elements(metadata, ns.dc, "title")[0];
  if (!titleElement) {
    titleElement = opf.createElementNS(ns.dc, `${prefix}:title`);
    metadata.insertBefore(titleElement, metadata.firstChild);
  }
  titleElement.textContent = title;

  for (const creator of elements(metadata, ns.dc, "creator")) {
    if (!isAuthor(creator, metas)) continue;
    const id = creator.getAttribute("id");
    for (const meta of metas) {
      if (id && meta.getAttribute("refines") === `#${id}`) {
        meta.parentNode?.removeChild(meta);
      }
    }
    creator.parentNode?.removeChild(creator);
  }
  let after: Element = titleElement;
  for (const author of authors) {
    const creator = opf.createElementNS(ns.dc, `${prefix}:creator`);
    creator.textContent = author;
    metadata.insertBefore(creator, after.nextSibling);
    after = creator;
  }
}

function zip(epub: Epub) {
  const files: Zippable = {
    // First and uncompressed, as OCF requires (EPUB 3.3, 4.3).
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
  };
  for (const [name, entry] of epub.entries) {
    if (name === "mimetype") continue;
    files[name] = [entry.data, { level: entry.stored ? 0 : 6 }];
  }
  return zipSync(files);
}

/**
 * Writes title, authors and optionally a JPEG cover into the package
 * document and returns the new file. Everything else is kept as it is.
 * Refuses copy-protected files.
 */
export function writeEpub(
  bytes: Uint8Array,
  book: { title: string; authors: string[]; cover?: Uint8Array },
) {
  const epub = open(bytes);
  if (epub.isProtected) throw new EpubError("The EPUB is copy-protected");
  setTitleAndAuthors(epub, book.title, book.authors);
  if (book.cover) setCover(epub, book.cover);
  epub.entries.set(epub.opfPath, {
    data: strToU8(new XMLSerializer().serializeToString(epub.opf)),
    stored: epub.entries.get(epub.opfPath)?.stored ?? false,
  });
  return zip(epub);
}
