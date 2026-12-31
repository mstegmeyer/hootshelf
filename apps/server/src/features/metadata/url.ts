import { lookup as dnsLookup } from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { networkInterfaces } from "node:os";
import { pipeline } from "node:stream";
import { constants, createGunzip } from "node:zlib";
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

/** The IPv6 network that a provider usually gives a household. */
const homePrefix = 56;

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
  if (ip === "168.63.129.16") return false; // Azure's services for its servers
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

  // IPv4 inside IPv6: mapped (::ffff:127.0.0.1 or ::ffff:7f00:1) or NAT64
  const prefix = ["::ffff:", "64:ff9b::"].find((start) => ip.startsWith(start));
  if (prefix) {
    const tail = ip.slice(prefix.length);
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
  const [first = 0, second = 0] = ip
    .split(":")
    .map((group) => Number.parseInt(group || "0", 16));
  if (first === 0x2001 && second < 0x200) return false; // protocols like Teredo
  if (first === 0x2002) return false; // 6to4, stands for an IPv4 address
  return (first & 0xe000) === 0x2000; // 2000::/3, all public addresses
}

/**
 * Tells the addresses of the networks that the server itself is in. With IPv6
 * the devices at home have public ones, and only the router keeps the internet
 * from them. Read for each request, as the networks change.
 */
function ownNetworks() {
  const own = new BlockList();
  const addresses = Object.values(networkInterfaces()).flatMap((a) => a ?? []);
  for (const { address, family, cidr } of addresses) {
    // Private ones are refused anyway, and the network of `::1` would take in
    // every IPv4 address.
    if (!isPublicIp(address)) continue;
    const prefix = cidr ? Number(cidr.split("/")[1]) : 128;
    if (family === "IPv4") own.addSubnet(address, Math.min(prefix, 32), "ipv4");
    else own.addSubnet(address, Math.min(prefix, homePrefix), "ipv6");
  }
  return own;
}

function areAllowed(ips: string[]) {
  const own = ownNetworks();
  return ips.every(
    (ip) => isPublicIp(ip) && !own.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4"),
  );
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (!lower || lower === "localhost") return true;
  if (isIP(lower.replace(/^\[|\]$/g, ""))) return false;
  if (!lower.includes(".")) return true;
  return blockedSuffixes.some((suffix) => lower.endsWith(suffix));
}

const hostNotAllowed = () =>
  new ApiError(400, "bad_request", "URL host is not allowed");

function assertAllowedHost({ hostname, port }: URL): void {
  const bare = hostname.replace(/^\[|\]$/g, "");
  // Such as mail. `port` is empty for the scheme's own port.
  const isOtherService = port !== "" && Number(port) < 1024;
  if (
    isBlockedHostname(hostname) ||
    (isIP(bare) && !areAllowed([bare])) ||
    isOtherService
  ) {
    throw hostNotAllowed();
  }
}

/**
 * Looks a name up for a connection and refuses private addresses and those of
 * the server's own networks. A check before the request would not do: the
 * connection looks the name up again and may get another answer.
 */
const lookupPublic: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, options, (error, address, family) => {
    const found = Array.isArray(address) ? address : [{ address }];
    if (!error && !areAllowed(found.map((a) => a.address))) {
      callback(hostNotAllowed(), []);
      return;
    }
    callback(error, address, family);
  });
};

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

/** Asks with `node:http`, as `fetch` cannot be given a lookup of our own. */
function openPage(url: URL, lookup: LookupFunction): Promise<IncomingMessage> {
  const { get } = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    get(
      url.href,
      {
        agent: false, // an open connection of another request skips the lookup
        lookup,
        maxHeaderSize: 64 * 1024, // a browser takes more than Node's 16 KB
        headers: {
          "user-agent": userAgent,
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "accept-language": "de-DE,de;q=0.9,en;q=0.8",
          // Amazon answers with a bot check without this.
          "accept-encoding": "gzip",
        },
        signal: AbortSignal.timeout(pageTimeoutMs),
      },
      resolve,
    )
      .on("error", reject)
      // A shop that switches protocols ends the request without an error.
      .on("close", reject);
  });
}

async function readTextLimited(
  res: IncomingMessage,
  maxBytes: number,
): Promise<string> {
  const isPacked = /^(x-)?gzip$/i.test(res.headers["content-encoding"] ?? "");
  const body = isPacked
    ? pipeline(
        res,
        // Like a browser, reads a page that was packed without a proper end.
        createGunzip({ finishFlush: constants.Z_SYNC_FLUSH }),
        // The loop below throws what goes wrong.
        () => {},
      )
    : res;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of body) {
    chunks.push(chunk);
    total += chunk.byteLength;
    if (total >= maxBytes) break;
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
  lookup: LookupFunction = lookupPublic,
): Promise<ExtractedPageBook> {
  let url = parseHttpUrl(rawUrl);

  const directIsbn = extractIsbn(safeDecode(url.href));
  if (directIsbn) {
    return { isbn13: directIsbn, query: titleFromUrl(url.href) };
  }

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    assertAllowedHost(url);

    let res: IncomingMessage;
    try {
      res = await openPage(url, lookup);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      return { isbn13: null, query: titleFromUrl(url.href) };
    }

    const { statusCode = 0 } = res;
    const { location } = res.headers;
    if (statusCode >= 300 && statusCode < 400 && location) {
      res.destroy();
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

    const contentType = res.headers["content-type"]
      ?.split(";")[0]
      ?.trim()
      .toLowerCase();
    const isHtml =
      contentType === "text/html" || contentType === "application/xhtml+xml";
    if (statusCode < 200 || statusCode >= 300 || !isHtml) {
      res.destroy();
      return { isbn13: null, query: titleFromUrl(url.href) };
    }

    try {
      const html = await readTextLimited(res, maxHtmlBytes);
      return extractBookFromHtml(html, url.href);
    } catch {
      return { isbn13: null, query: titleFromUrl(url.href) };
    }
  }

  return { isbn13: null, query: titleFromUrl(url.href) };
}
