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
const urlPattern = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;
const trailingPunctuation = /[.,;:!?)'"\]]+$/;

/** First http(s) URL in `text`, trimmed of trailing sentence punctuation. */
export function extractUrl(text: string): string | null {
  const match = urlPattern.exec(text);
  if (!match) return null;
  const cleaned = match[0].replace(trailingPunctuation, "");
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
    .trim();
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
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (name) {
      const author = readAuthorName(obj.author);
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

const jsonLdPattern =
  /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
const metaTagPattern = /<meta\b[^>]*>/gi;
const attrPattern =
  /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
const itempropIsbnPattern =
  /<[a-z0-9]+\b[^>]*itemprop=["']isbn["'][^>]*>([^<]{10,25})</gi;
const labeledIsbnPattern =
  /(?:["'](?:isbn(?:13|10)?|gtin13)["']\s*:\s*["']|(?:isbn(?:-?1[03])?|ean)\s*[:#]?\s*)(97[89](?:[\s-]?[0-9]){10}|(?:[0-9][\s-]?){9}[0-9Xx])/gi;
const titleTagPattern = /<title\b[^>]*>([\s\S]*?)<\/title>/i;

function parseMetaAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of tag.matchAll(attrPattern)) {
    const name = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    if (name) attrs[name] = decodeHtmlEntities(value).trim();
  }
  return attrs;
}

/**
 * Extracts an ISBN-13 and/or a fallback title search query from a bookshop
 * HTML page (JSON-LD, OpenGraph/meta tags, microdata, labelled ISBNs, title).
 */
export function extractBookFromHtml(
  html: string,
  pageUrl?: string,
): ExtractedPageBook {
  const jsonLd: JsonLdResult = { isbn13: null, title: null };
  for (const match of html.matchAll(jsonLdPattern)) {
    const body = match[1]?.trim();
    if (!body) continue;
    try {
      scanJsonLdNode(JSON.parse(body), jsonLd);
    } catch {
      // Ignore malformed JSON-LD blocks on third-party pages.
    }
  }

  let metaIsbn: string | null = null;
  let ogTitle: string | null = null;
  for (const match of html.matchAll(metaTagPattern)) {
    const attrs = parseMetaAttributes(match[0]);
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

  let microdataIsbn: string | null = null;
  if (!jsonLd.isbn13 && !metaIsbn) {
    for (const match of html.matchAll(itempropIsbnPattern)) {
      const candidate = extractIsbn(decodeHtmlEntities(match[1] ?? ""));
      if (candidate) {
        microdataIsbn = candidate;
        break;
      }
    }
  }

  let labeledIsbn: string | null = null;
  if (!jsonLd.isbn13 && !metaIsbn && !microdataIsbn) {
    for (const match of html.matchAll(labeledIsbnPattern)) {
      const candidate = normalizeIsbn(match[1] ?? "");
      if (candidate) {
        labeledIsbn = candidate;
        break;
      }
    }
  }

  const htmlTitleMatch = titleTagPattern.exec(html);
  const htmlTitle = htmlTitleMatch?.[1]
    ? decodeHtmlEntities(htmlTitleMatch[1])
    : null;

  const isbn13 = jsonLd.isbn13 ?? metaIsbn ?? microdataIsbn ?? labeledIsbn;
  const query =
    (jsonLd.title ? cleanBookQuery(jsonLd.title) : null) ??
    (ogTitle ? cleanBookQuery(ogTitle) : null) ??
    (htmlTitle ? cleanBookQuery(htmlTitle) : null) ??
    (pageUrl ? titleFromUrl(pageUrl) : null);

  return { isbn13, query };
}
