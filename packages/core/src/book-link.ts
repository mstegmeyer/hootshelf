import { extractIsbn, normalizeIsbn } from "./isbn.ts";

export type SharedBookInput = {
  url?: string | null;
  text?: string | null;
  title?: string | null;
};

export type ParsedSharedBook = {
  /** Valid ISBN-13 found directly in the shared URL, text or title. */
  isbn13: string | null;
  /** First http(s) URL found in the shared payload, if any. */
  url: string | null;
  /** Fallback search query derived from the title, text or URL slug. */
  query: string | null;
};

export type ExtractedPageBook = {
  isbn13: string | null;
  query: string | null;
};

const maxQueryLength = 200;
/** What is read of a text that may hold more than the title. */
const maxTextLength = 10 * maxQueryLength;
const urlPattern = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;
const trailingPunctuationChars = new Set([
  ".",
  ",",
  ";",
  ":",
  "!",
  "?",
  ")",
  "'",
  '"',
  "]",
]);

function stripTrailingPunctuation(value: string): string {
  let end = value.length;
  while (end > 0 && trailingPunctuationChars.has(value[end - 1] ?? "")) {
    end -= 1;
  }
  return value.slice(0, end);
}

/** First http(s) URL in `text`, trimmed of trailing sentence punctuation. */
export function extractUrl(text: string): string | null {
  const match = urlPattern.exec(text);
  if (!match) return null;
  const cleaned = stripTrailingPunctuation(match[0]);
  return /^https?:\/\/[^/\s]+/i.test(cleaned) ? cleaned : null;
}

const storeSuffixes = [
  /\s*[|–—-]\s*(?:thalia(?:\.[a-z]+)?|hugendubel(?:\.[a-z]+)?|osiander(?:\.[a-z]+)?|b[uü]cher\.de|buchhandlung(?:\.[a-z]+)?|genialokal(?:\.[a-z]+)?|orell\s*f[uü]ssli|weltbild|medimops|rebuy|goodreads|the\s*storygraph|storygraph|waterstones|barnes\s*&\s*noble|bookshop\.org|lovelybooks|dnb|wikipedia).*$/i,
  /\s*[:|–—-]\s*amazon\.[a-z.]+.*$/i,
  /\s*[|–—-]\s*(?:online\s+kaufen|jetzt\s+kaufen|buch\s+kaufen|b[uü]cher\s+online\s+kaufen).*$/i,
  /\s+(?:als\s+(?:e-?book|buch|taschenbuch|gebundene\s+ausgabe|h[oö]rbuch|audiobook|download)\s+)?(?:online\s+|jetzt\s+)?kaufen\b.*$/i,
];

const formatSuffixes = [
  /\s*\((?:taschenbuch|gebundene\s+ausgabe|paperback|hardcover|kindle\s+edition|ebook|e-book|h[oö]rbuch|audiobook)\)\s*$/i,
  /\s*:\s*(?:taschenbuch|gebundene\s+ausgabe|paperback|hardcover|kindle\s+edition|ebook|e-book|b[uü]cher)\s*$/i,
];

/**
 * Turns a web page title or shared text into a clean search query by removing
 * URLs, bookshop branding suffixes and excess whitespace.
 */
export function cleanBookQuery(raw: string): string | null {
  let value = raw
    .replace(new RegExp(urlPattern.source, "gi"), " ")
    .replace(/\s+/g, " ")
    .trim()
    // The patterns below take minutes on a very long run of dashes or quotes.
    .slice(0, maxTextLength);
  if (!value) return null;

  for (const suffix of storeSuffixes) {
    value = value.replace(suffix, "").trim();
  }
  for (const suffix of formatSuffixes) {
    value = value.replace(suffix, "").trim();
  }
  value = value
    .replace(/^[\s|–—:-]+|[\s|–—:-]+$/g, "")
    .replace(/^["'„“”‚‘’«»]+|["'„“”‚‘’«»]+$/g, "")
    .trim();
  if (!value) return null;
  return value.length > maxQueryLength
    ? value.slice(0, maxQueryLength).trim()
    : value;
}

const ignoredPathSegments = new Set([
  "dp",
  "gp",
  "product",
  "shop",
  "home",
  "artikeldetails",
  "book",
  "books",
  "show",
  "isbn",
  "ref",
  "detail",
  "details",
  "item",
  "p",
  "d",
  "de",
  "en",
  "us",
  "uk",
  "buecher",
  "buch",
  "ebook",
  "ebooks",
]);

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Extracts a readable title candidate from a bookshop URL's path slug
 * (such as `/Der-Vorleser-Bernhard-Schlink/dp/B00...`), or null when the URL
 * has only opaque IDs.
 */
export function titleFromUrl(url: string): string | null {
  const withoutScheme = url.replace(/^https?:\/\/[^/?#]+/i, "");
  const pathOnly = withoutScheme.split(/[?#]/)[0] ?? "";
  const segments = pathOnly
    .split("/")
    .map((segment) => safeDecode(segment).trim())
    .filter(Boolean);

  for (const segment of segments) {
    const lower = segment.toLowerCase();
    if (ignoredPathSegments.has(lower)) continue;
    if (/^[a-z]?\d[\da-z]*$/i.test(segment)) continue; // opaque id like A1063195462, B09XYZ1234
    if (/^ref=/i.test(segment)) continue;
    // Goodreads slugs look like `12345.The_Name_of_the_Wind` or `12345-the-name`.
    const stripped = segment
      .replace(/^\d+[._-]/, "")
      .replace(/\.(?:html?|php|aspx?)$/i, "")
      .replace(/[-_+]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const words = stripped
      .split(" ")
      .filter((w) => /[a-z\u00C0-\u024F]{2,}/i.test(w));
    if (
      words.length >= 2 ||
      (words.length === 1 && (words[0]?.length ?? 0) >= 6)
    ) {
      return cleanBookQuery(stripped);
    }
  }
  return null;
}

/**
 * Extracts an ISBN, URL and fallback search query from a system share payload.
 */
export function parseSharedBook(input: SharedBookInput): ParsedSharedBook {
  const rawUrl = input.url?.trim() || "";
  const rawText = input.text?.trim() || "";
  const rawTitle = input.title?.trim() || "";

  const url = extractUrl(rawUrl) ?? extractUrl(rawText);
  const decodedUrl = url ? safeDecode(url) : null;

  const isbn13 =
    (decodedUrl ? extractIsbn(decodedUrl) : null) ??
    (rawText ? extractIsbn(rawText) : null) ??
    (rawTitle ? extractIsbn(rawTitle) : null);

  const query =
    (rawTitle ? cleanBookQuery(rawTitle) : null) ??
    (rawText ? cleanBookQuery(rawText) : null) ??
    (url ? titleFromUrl(url) : null);

  return { isbn13, url, query };
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

type JsonLdResult = {
  isbn13: string | null;
  title: string | null;
};

function readAuthorName(author: unknown): string | null {
  if (typeof author === "string") return author.trim() || null;
  if (Array.isArray(author)) {
    for (const item of author) {
      const name = readAuthorName(item);
      if (name) return name;
    }
    return null;
  }
  if (author && typeof author === "object" && "name" in author) {
    const name = (author as { name?: unknown }).name;
    return typeof name === "string" ? name.trim() || null : null;
  }
  return null;
}

function isBookLikeType(typeValue: unknown): boolean {
  const types = Array.isArray(typeValue) ? typeValue : [typeValue];
  return types.some(
    (entry) =>
      typeof entry === "string" &&
      /(?:^|[:/])(book|audiobook|product|creativework)$/i.test(entry.trim()),
  );
}

function scanJsonLdNode(node: unknown, found: JsonLdResult): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) scanJsonLdNode(item, found);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (!found.isbn13) {
    for (const key of ["isbn", "gtin13", "gtin", "gtin14"]) {
      const raw = obj[key];
      const values = Array.isArray(raw) ? raw : [raw];
      for (const value of values) {
        if (typeof value === "string" || typeof value === "number") {
          const isbn13 = normalizeIsbn(String(value));
          if (isbn13) {
            found.isbn13 = isbn13;
            break;
          }
        }
      }
      if (found.isbn13) break;
    }
  }
  if (!found.title && isBookLikeType(obj["@type"])) {
    // Cut, as looking for a very long author in a very long name takes minutes.
    const name =
      typeof obj.name === "string"
        ? obj.name.trim().slice(0, maxTextLength)
        : "";
    if (name) {
      const author = readAuthorName(obj.author)?.slice(0, maxTextLength);
      found.title =
        author && !name.toLowerCase().includes(author.toLowerCase())
          ? `${name} ${author}`
          : name;
    }
  }
  for (const key of ["@graph", "mainEntity", "itemOffered", "workExample"]) {
    if (key in obj) scanJsonLdNode(obj[key], found);
  }
}

const isAttrNameChar = (ch: string) => /[a-zA-Z0-9_:.-]/.test(ch);
const isSpaceChar = (ch: string) =>
  ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";

function parseTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  // Skip `<tagName`
  while (i < tag.length && !isSpaceChar(tag[i] ?? "") && tag[i] !== ">") i += 1;

  while (i < tag.length) {
    while (
      i < tag.length &&
      (isSpaceChar(tag[i] ?? "") || tag[i] === "/" || tag[i] === ">")
    ) {
      i += 1;
    }
    const nameStart = i;
    while (i < tag.length && isAttrNameChar(tag[i] ?? "")) i += 1;
    if (i === nameStart) {
      i += 1;
      continue;
    }
    const name = tag.slice(nameStart, i).toLowerCase();
    while (i < tag.length && isSpaceChar(tag[i] ?? "")) i += 1;
    if (tag[i] !== "=") continue;
    i += 1;
    while (i < tag.length && isSpaceChar(tag[i] ?? "")) i += 1;
    if (i >= tag.length) break;

    let value = "";
    const quote = tag[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const valStart = i;
      const closeIdx = tag.indexOf(quote, valStart);
      if (closeIdx === -1) break;
      value = tag.slice(valStart, closeIdx);
      i = closeIdx + 1;
    } else {
      const valStart = i;
      while (
        i < tag.length &&
        !isSpaceChar(tag[i] ?? "") &&
        tag[i] !== ">" &&
        tag[i] !== "/"
      ) {
        i += 1;
      }
      value = tag.slice(valStart, i);
    }
    attrs[name] = decodeHtmlEntities(value).trim();
  }
  return attrs;
}

function extractJsonLdBlocks(html: string, lower: string): string[] {
  const blocks: string[] = [];
  let pos = 0;
  while (pos < lower.length) {
    const open = lower.indexOf("<script", pos);
    if (open === -1) break;
    const tagEnd = lower.indexOf(">", open + 7);
    if (tagEnd === -1) break;
    const close = lower.indexOf("</script", tagEnd + 1);
    if (close === -1) break;
    const attrs = parseTagAttributes(html.slice(open, tagEnd + 1));
    if (attrs.type?.toLowerCase().includes("application/ld+json")) {
      const body = html.slice(tagEnd + 1, close).trim();
      if (body) blocks.push(body);
    }
    pos = close + 8;
  }
  return blocks;
}

function extractMetaTags(
  html: string,
  lower: string,
): Record<string, string>[] {
  const tags: Record<string, string>[] = [];
  let pos = 0;
  while (pos < lower.length) {
    const open = lower.indexOf("<meta", pos);
    if (open === -1) break;
    const next = lower[open + 5] ?? "";
    if (next && !isSpaceChar(next) && next !== "/" && next !== ">") {
      pos = open + 5;
      continue;
    }
    const end = lower.indexOf(">", open + 5);
    if (end === -1) break;
    tags.push(parseTagAttributes(html.slice(open, end + 1)));
    pos = end + 1;
  }
  return tags;
}

function extractItempropIsbn(html: string, lower: string): string | null {
  for (const needle of ['itemprop="isbn"', "itemprop='isbn'"]) {
    let pos = 0;
    while (pos < lower.length) {
      const idx = lower.indexOf(needle, pos);
      if (idx === -1) break;
      const tagEnd = lower.indexOf(">", idx + needle.length);
      if (tagEnd === -1) break;
      const nextOpen = lower.indexOf("<", tagEnd + 1);
      if (nextOpen !== -1 && nextOpen - tagEnd <= 40) {
        const inner = decodeHtmlEntities(html.slice(tagEnd + 1, nextOpen));
        const candidate = extractIsbn(inner);
        if (candidate) return candidate;
      }
      pos = tagEnd + 1;
    }
  }
  return null;
}

const isbnLabelAnchor = /\b(?:isbn(?:-?1[03])?|gtin13|ean)\b/gi;

function extractLabeledIsbn(html: string): string | null {
  for (const match of html.matchAll(isbnLabelAnchor)) {
    const start = (match.index ?? 0) + match[0].length;
    const window = html.slice(start, start + 36);
    const candidate = extractIsbn(window);
    if (candidate) return candidate;
  }
  return null;
}

function extractHtmlTitle(html: string, lower: string): string | null {
  const open = lower.indexOf("<title");
  if (open === -1) return null;
  const tagEnd = lower.indexOf(">", open + 6);
  if (tagEnd === -1) return null;
  const close = lower.indexOf("</title", tagEnd + 1);
  if (close === -1) return null;
  return decodeHtmlEntities(html.slice(tagEnd + 1, close));
}

/**
 * Extracts an ISBN-13 and/or a fallback title search query from a bookshop
 * HTML page (JSON-LD, OpenGraph/meta tags, microdata, labelled ISBNs, title).
 */
export function extractBookFromHtml(
  html: string,
  pageUrl?: string,
): ExtractedPageBook {
  const lower = html.toLowerCase();
  const jsonLd: JsonLdResult = { isbn13: null, title: null };
  for (const body of extractJsonLdBlocks(html, lower)) {
    try {
      scanJsonLdNode(JSON.parse(body), jsonLd);
    } catch {
      // Ignore malformed JSON-LD blocks on third-party pages.
    }
  }

  let metaIsbn: string | null = null;
  let ogTitle: string | null = null;
  for (const attrs of extractMetaTags(html, lower)) {
    const content = attrs.content;
    if (!content) continue;
    const key = (
      attrs.property ||
      attrs.name ||
      attrs.itemprop ||
      ""
    ).toLowerCase();
    if (
      !metaIsbn &&
      (key === "book:isbn" ||
        key === "isbn" ||
        key === "citation_isbn" ||
        key === "dc.identifier" ||
        key === "dcterms.identifier")
    ) {
      metaIsbn = extractIsbn(content);
    }
    if (
      !ogTitle &&
      (key === "og:title" ||
        key === "twitter:title" ||
        key === "citation_title" ||
        key === "dc.title")
    ) {
      ogTitle = content;
    }
  }

  const microdataIsbn =
    !jsonLd.isbn13 && !metaIsbn ? extractItempropIsbn(html, lower) : null;
  const labeledIsbn =
    !jsonLd.isbn13 && !metaIsbn && !microdataIsbn
      ? extractLabeledIsbn(html)
      : null;
  const htmlTitle = extractHtmlTitle(html, lower);

  const isbn13 = jsonLd.isbn13 ?? metaIsbn ?? microdataIsbn ?? labeledIsbn;
  const query =
    (jsonLd.title ? cleanBookQuery(jsonLd.title) : null) ??
    (ogTitle ? cleanBookQuery(ogTitle) : null) ??
    (htmlTitle ? cleanBookQuery(htmlTitle) : null) ??
    (pageUrl ? titleFromUrl(pageUrl) : null);

  return { isbn13, query };
}
