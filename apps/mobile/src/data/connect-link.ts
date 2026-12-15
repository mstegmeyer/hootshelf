import { serverOrigin } from "./server-address.ts";

/** What a connect link or code tells the connect screen. */
export type ConnectDetails = { server: string; email: string };

const longestEmail = 254;

/**
 * The server and e-mail from the parts of a connect link, or undefined when
 * the server is not an `http://` or `https://` address. The e-mail may be
 * missing; it is shown for the person to check, never trusted.
 */
export function connectDetails(
  server: string | undefined,
  email: string | undefined,
): ConnectDetails | undefined {
  const address = server?.trim() ?? "";
  if (!/^https?:\/\//i.test(address)) return undefined;
  const origin = serverOrigin(address);
  if (origin === undefined) return undefined;
  const mail = email?.trim() ?? "";
  if (mail.length > longestEmail || /\s/.test(mail)) {
    return undefined;
  }
  return { server: origin, email: mail };
}

/**
 * The server the connect screen checks when it opens: a connect link's server
 * wins over the address stored from the last session, and with neither
 * nothing is checked.
 */
export function addressToCheckOnStart(
  storedServer: string | undefined,
  link: ConnectDetails | undefined,
): string | undefined {
  if (link !== undefined) return link.server;
  return storedServer || undefined;
}

function decode(part: string): string | undefined {
  try {
    return decodeURIComponent(part.replace(/\+/g, " "));
  } catch {
    return undefined;
  }
}

/**
 * Reads `hootshelf://connect?server=<address>&email=<e-mail>`, as in the QR
 * code on the web app's Account page. Anything else is refused: another
 * scheme or host, or a server that is not an http(s) address. Parsed by hand,
 * as Hermes has no `URL`.
 */
export function parseConnectLink(text: string): ConnectDetails | undefined {
  const match = /^hootshelf:\/\/connect\/?\?([^#]*)(?:#.*)?$/i.exec(
    text.trim(),
  );
  if (match === null) return undefined;
  const values = new Map<string, string>();
  for (const pair of (match[1] ?? "").split("&")) {
    const [rawKey = "", rawValue = ""] = pair.split(/=(.*)/s);
    const key = decode(rawKey);
    const value = decode(rawValue);
    if (key === undefined || value === undefined) return undefined;
    if (!values.has(key)) values.set(key, value);
  }
  return connectDetails(values.get("server"), values.get("email"));
}
