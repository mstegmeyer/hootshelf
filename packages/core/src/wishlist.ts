const homeNames = /(^localhost|\.localhost|\.local|\.lan|\.home\.arpa)$/;
const privateIpv4 =
  /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const privateIpv6 = /^(::1$|f[cd]|fe[89ab])/;

/**
 * Whether an address is of a kind that only the home network reaches: a
 * private address, or a name that is not one of the internet's.
 */
export function isHomeOnlyAddress(address: string): boolean {
  // Not `URL`, which React Native has only in part.
  const host = address
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[/?#]/)[0]
    ?.toLowerCase();
  if (!host) return false;
  const ipv6 = /^\[(.*)\]/.exec(host)?.[1];
  if (ipv6) return privateIpv6.test(ipv6);
  const name = host.split(":")[0] ?? "";
  if (/^[\d.]+$/.test(name)) return privateIpv4.test(name);
  return !name.includes(".") || homeNames.test(name);
}

/** A wishlist to paste into a message, for whoever cannot open the link. */
export function wishlistText(
  heading: string,
  books: { title: string; authors: string[] }[],
): string {
  const lines = books.map(({ title, authors }) =>
    authors.length > 0 ? `• ${title} – ${authors.join(", ")}` : `• ${title}`,
  );
  return [heading, ...lines].join("\n");
}
