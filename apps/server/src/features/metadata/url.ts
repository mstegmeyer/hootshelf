import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  type ExtractedPageBook,
  extractBookFromHtml,
  extractIsbn,
  titleFromUrl,
} from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import { userAgent } from "./source.ts";

const maxRedirects = 5;
const maxHtmlBytes = 512 * 1024;
const pageTimeoutMs = 8000;

const blockedSuffixes = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
  ".home",
  ".fritz.box",
];

function isPublicIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    return false;
  }
  const [a = 0, b = 0, c = 0] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a >= 224) return false; // multicast and reserved
  return true;
}

export function isPublicIp(raw: string): boolean {
  const ip = raw.toLowerCase().replace(/^\[|\]$/g, "");
  const version = isIP(ip);
  if (version === 4) return isPublicIpv4(ip);
  if (version !== 6) return false;

  if (ip === "::" || ip === "::1") return false;
  // IPv4-mapped IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice("::ffff:".length);
    if (isIP(tail) === 4) return isPublicIpv4(tail);
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1] ?? "0", 16);
      const lo = Number.parseInt(hexMatch[2] ?? "0", 16);
      return isPublicIpv4(
        `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`,
      );
    }
    return false;
  }
  const firstGroup = Number.parseInt(ip.split(":")[0] || "0", 16);
  if ((firstGroup & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((firstGroup & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((firstGroup & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (!lower || lower === "localhost") return true;
  if (isIP(lower.replace(/^\[|\]$/g, ""))) return false;
  if (!lower.includes(".")) return true;
  return blockedSuffixes.some((suffix) => lower.endsWith(suffix));
}

export type HostResolver = (
  hostname: string,
) => Promise<Array<{ address: string }>>;

const defaultResolve: HostResolver = (hostname) =>
  dnsLookup(hostname, { all: true });

async function assertPublicHost(
  hostname: string,
  resolve: HostResolver,
): Promise<void> {
  if (isBlockedHostname(hostname)) {
    throw new ApiError(400, "bad_request", "URL host is not allowed");
  }
  const bare = hostname.replace(/^\[|\]$/g, "");
  if (isIP(bare)) {
    if (!isPublicIp(bare)) {
      throw new ApiError(400, "bad_request", "URL host is not allowed");
    }
    return;
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await resolve(bare);
  } catch {
    return;
  }
  if (addresses.length > 0 && !addresses.every((a) => isPublicIp(a.address))) {
    throw new ApiError(400, "bad_request", "URL host is not allowed");
  }
}

function parseHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "bad_request", "Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError(
      400,
      "bad_request",
      "Only http and https URLs are supported",
    );
  }
  return url;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function readTextLimited(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<string> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = body.getReader();
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice =
        value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Resolves a bookshop or review URL to an ISBN-13 and/or a fallback search
 * query. Follows redirects (such as `amzn.eu` short links) and extracts book
 * metadata from JSON-LD, meta tags and the page title while blocking private
 * network hosts.
 */
export async function resolveBookUrl(
  rawUrl: string,
  resolve: HostResolver = defaultResolve,
): Promise<ExtractedPageBook> {
  let url = parseHttpUrl(rawUrl);

  const directIsbn = extractIsbn(safeDecode(url.href));
  if (directIsbn) {
    return { isbn13: directIsbn, query: titleFromUrl(url.href) };
  }

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    await assertPublicHost(url.hostname, resolve);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: {
          "user-agent": userAgent,
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "accept-language": "de-DE,de;q=0.9,en;q=0.8",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(pageTimeoutMs),
      });
    } catch {
      return { isbn13: null, query: titleFromUrl(url.href) };
    }

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      if (redirects >= maxRedirects) {
        return { isbn13: null, query: titleFromUrl(url.href) };
      }
      url = parseHttpUrl(new URL(location, url).href);
      const redirectIsbn = extractIsbn(safeDecode(url.href));
      if (redirectIsbn) {
        return { isbn13: redirectIsbn, query: titleFromUrl(url.href) };
      }
      continue;
    }

    const contentType =
      res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
      "";
    const isHtml =
      contentType === "text/html" || contentType === "application/xhtml+xml";
    if (!res.ok || !res.body || !isHtml) {
      return { isbn13: null, query: titleFromUrl(url.href) };
    }

    try {
      const html = await readTextLimited(res.body, maxHtmlBytes);
      return extractBookFromHtml(html, url.href);
    } catch {
      return { isbn13: null, query: titleFromUrl(url.href) };
    }
  }

  return { isbn13: null, query: titleFromUrl(url.href) };
}
