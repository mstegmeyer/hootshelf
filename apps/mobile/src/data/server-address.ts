export type AddressProblem = "needsHTTPS";

interface ParsedOrigin {
  scheme: "http" | "https";
  host: string;
  port: string;
}

// Parsed by hand: React Native's URL class is incomplete and Hermes has none.
function parseOrigin(input: string): ParsedOrigin | undefined {
  let text = input.trim();
  if (!text.includes("://")) text = `https://${text}`;

  const match = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(text);
  if (match === null) return undefined;
  const scheme = match[1]?.toLowerCase();
  if (scheme !== "http" && scheme !== "https") return undefined;

  const authority = (match[2] ?? "").slice(
    (match[2] ?? "").lastIndexOf("@") + 1,
  );
  const hostAndPort = /^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(authority);
  if (hostAndPort === null) return undefined;
  const host = (hostAndPort[1] ?? "").toLowerCase();
  const port = hostAndPort[2] ?? "";

  const isValidHost = host.startsWith("[")
    ? parseIPv6(host.slice(1, -1)) !== undefined
    : /^[a-z0-9._~!$&'()*+,;=-]+$/i.test(host);
  return isValidHost ? { scheme, host, port } : undefined;
}

/**
 * The origin the user means, with `https://` unless they typed a scheme.
 * Paths are dropped: the web interface and its API live at the root.
 */
export function serverOrigin(input: string): string | undefined {
  const parsed = parseOrigin(input);
  if (parsed === undefined) return undefined;
  const port = parsed.port === "" ? "" : `:${parsed.port}`;
  return `${parsed.scheme}://${parsed.host}${port}`;
}

/**
 * The origins to try for what the user typed, in order. Without a scheme the
 * address is tried with `https://` and, on the local network only, then with
 * `http://`, since most home servers speak plain HTTP. A typed scheme is the
 * only candidate. Empty for an address that makes no sense.
 */
export function candidateOrigins(input: string): string[] {
  const origin = serverOrigin(input);
  const parsed = parseOrigin(input);
  if (origin === undefined || parsed === undefined) return [];
  if (input.includes("://") || !isLocalNetwork(parsed.host)) return [origin];
  return [origin, origin.replace(/^https:/, "http:")];
}

/** Name suffixes reserved or conventional for home networks. */
export const homeDomains = [
  "home.arpa",
  "fritz.box",
  "lan",
  "internal",
  "home",
];

/**
 * Plain HTTP is only allowed to these hosts: unqualified names, `.local`
 * names, private IP ranges and names under `homeDomains`. On iOS, App
 * Transport Security enforces the same rule through the exceptions in
 * app.config.ts; Android allows all plain HTTP, so only this check does.
 */
export function isLocalNetwork(host: string): boolean {
  const name = host.toLowerCase().replace(/^[[\]]+|[[\]]+$/g, "");

  const ipv4 = parseIPv4(name);
  if (ipv4 !== undefined) {
    const [a = 0, b = 0] = ipv4;
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && (b & 0xf0) === 16) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }

  const ipv6 = parseIPv6(name);
  if (ipv6 !== undefined) {
    const [first = 0] = ipv6;
    const isLoopback =
      ipv6.slice(0, 7).every((group) => group === 0) && ipv6[7] === 1;
    const isLinkLocal = (first & 0xffc0) === 0xfe80;
    const isUniqueLocal = (first & 0xfe00) === 0xfc00;
    return isLoopback || isLinkLocal || isUniqueLocal;
  }

  // Not names: they connect to what they decode to, which may be on the internet.
  if (name.includes("%") || /^(\d+|0x[0-9a-f]*)$/.test(name)) return false;

  return (
    !name.includes(".") ||
    name.endsWith(".local") ||
    homeDomains.some((domain) => name.endsWith(`.${domain}`))
  );
}

/** What is wrong with using this origin, if anything. */
export function addressProblem(origin: string): AddressProblem | undefined {
  const parsed = parseOrigin(origin);
  if (parsed?.scheme === "http" && !isLocalNetwork(parsed.host))
    return "needsHTTPS";
  return undefined;
}

function parseIPv4(text: string): number[] | undefined {
  const parts = text.split(".");
  if (parts.length !== 4) return undefined;
  const octets = parts.map((part) =>
    /^(0|[1-9]\d{0,2})$/.test(part) ? Number(part) : Number.NaN,
  );
  return octets.every((octet) => octet <= 255) ? octets : undefined;
}

function parseIPv6(text: string): number[] | undefined {
  const zoneStart = text.indexOf("%");
  const address = zoneStart === -1 ? text : text.slice(0, zoneStart);
  if (zoneStart !== -1 && zoneStart === text.length - 1) return undefined;

  let groups = address;
  const lastColon = address.lastIndexOf(":");
  const embeddedIPv4 = address.includes(".")
    ? parseIPv4(address.slice(lastColon + 1))
    : undefined;
  if (address.includes(".")) {
    if (embeddedIPv4 === undefined) return undefined;
    const [a = 0, b = 0, c = 0, d = 0] = embeddedIPv4;
    groups = `${address.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = groups.split("::");
  if (halves.length > 2) return undefined;
  const parseHalf = (half: string | undefined): number[] | undefined => {
    if (half === undefined || half === "") return [];
    const parts = half.split(":");
    if (!parts.every((part) => /^[0-9a-f]{1,4}$/i.test(part))) return undefined;
    return parts.map((part) => Number.parseInt(part, 16));
  };

  const head = parseHalf(halves[0]);
  const tail = parseHalf(halves[1]);
  if (head === undefined || tail === undefined) return undefined;
  if (halves.length === 1) return head.length === 8 ? head : undefined;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return undefined;
  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}
