const dummyOrigin = "http://hootshelf.local";

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates that a redirect target is a safe same-origin relative path,
 * preventing open redirects to external URLs or back into auth pages.
 */
export function sanitizeRedirect(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  )
    return undefined;
  if (hasControlChar(value)) return undefined;

  let url: URL;
  try {
    url = new URL(value, dummyOrigin);
  } catch {
    return undefined;
  }
  if (url.origin !== dummyOrigin) return undefined;
  if (!url.pathname.startsWith("/") || url.pathname.startsWith("//"))
    return undefined;
  if (url.pathname === "/login" || url.pathname === "/setup") return undefined;

  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Builds the `/login` search params for an unauthenticated redirect.
 * Omits `redirect` when the user was already heading to the default `/library`.
 */
export function loginRedirectSearch(href: string): { redirect?: string } {
  const target = sanitizeRedirect(href);
  if (!target || target === "/" || target === "/library") return {};
  return { redirect: target };
}
