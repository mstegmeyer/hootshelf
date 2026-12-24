const isbn10Check = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? "X" : String(check);
};

const isbn13Check = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
};

/**
 * Accepts ISBN-10 or ISBN-13 with or without hyphens and spaces and returns
 * the ISBN-13, or null when the input is not a valid ISBN.
 */
export function normalizeIsbn(input: string): string | null {
  const value = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(value)) {
    if (isbn10Check(value) !== value[9]) return null;
    const twelve = `978${value.slice(0, 9)}`;
    return twelve + isbn13Check(twelve);
  }
  if (/^97[89]\d{10}$/.test(value)) {
    return isbn13Check(value) === value[12] ? value : null;
  }
  return null;
}

/** The ISBN-10 of the same book, or null for a 979 ISBN, which has none. */
export function isbn10Of(isbn13: string): string | null {
  if (!isbn13.startsWith("978")) return null;
  const digits = isbn13.slice(3, 12);
  return digits + isbn10Check(digits);
}

const isbn13Pattern = /(?<![0-9])97[89](?:[\s-]?[0-9]){10}(?![0-9])/g;
const isbn10Pattern =
  /(?<![0-9A-Za-z])(?:[0-9][\s-]?){9}[0-9Xx](?![0-9A-Za-z])/g;

/**
 * Finds every valid ISBN-13 or ISBN-10 anywhere in `text`, normalised to
 * ISBN-13 and deduplicated, with ISBN-13 matches listed before ISBN-10 matches.
 */
export function extractIsbns(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string) => {
    const isbn13 = normalizeIsbn(candidate);
    if (isbn13 && !seen.has(isbn13)) {
      seen.add(isbn13);
      found.push(isbn13);
    }
  };

  // Mask matched ISBN-13 spans so their trailing 10 digits cannot also match
  // as an ISBN-10.
  const withoutIsbn13 = text.replace(isbn13Pattern, (match) => {
    const isbn13 = normalizeIsbn(match);
    if (!isbn13) return match;
    add(match);
    return " ".repeat(match.length);
  });

  for (const match of withoutIsbn13.matchAll(isbn10Pattern)) {
    add(match[0]);
  }
  return found;
}

/** First valid ISBN-13 or ISBN-10 found in `text`, normalised to ISBN-13. */
export function extractIsbn(text: string): string | null {
  return extractIsbns(text)[0] ?? null;
}
