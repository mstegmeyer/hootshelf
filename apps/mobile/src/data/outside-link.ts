/** The address of a widget's book, in every version of the widget. */
const bookPage = /^reading\/books\/[\w-]+$/;

/** The app's routes for the QR code, sharing, quick actions and the widget. */
const openRoutes = new Map<string, readonly string[]>([
  ["", []],
  ["connect", ["server", "email"]],
  ["share", ["url", "text", "title"]],
  ["scan", []],
  ["player", ["bookId", "fileId"]],
  ["read", ["bookId", "fileId"]],
]);

/**
 * The route that a `hootshelf://` link may open, with only the parameters
 * meant for it, or null. Any web page or book can hold such a link, and the
 * other routes trust what they are given.
 */
export function outsideLinkHref(url: string): string | null {
  const [, path = "", query = ""] =
    /^(?:hootshelf:\/\/)?([^?#]*)(?:\?([^#]*))?/i.exec(url) ?? [];
  const route = path.replace(/^\/+|\/+$/g, "");
  // The books of the start page have no "reading" before them any more.
  if (bookPage.test(route)) return `/${route.slice("reading/".length)}`;
  const names = openRoutes.get(route);
  if (!names) return null;
  const given = new URLSearchParams(query);
  const params = new URLSearchParams();
  for (const name of names) {
    const value = given.get(name);
    if (value !== null) params.set(name, value);
  }
  return params.size > 0 ? `/${route}?${params}` : `/${route}`;
}
