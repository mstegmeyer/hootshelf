import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isLanguage, resources } from "@hootshelf/locales/web";
import { parseAccept } from "hono/utils/accept";

/**
 * The web app's page for a shared wishlist, under a title of its own: a
 * messenger's preview shows it without running the app, to whoever is in the
 * chat, so it names no one and no book.
 */
export function wishPage(webDir: string, headers: Headers) {
  const language =
    parseAccept(headers.get("accept-language") ?? "")
      .map(({ type }) => type.slice(0, 2))
      .find(isLanguage) ?? "en";
  const { previewTitle } = resources[language].wishlist.page;
  return readFileSync(join(webDir, "index.html"), "utf8").replace(
    /<title>[^<]*<\/title>/,
    [
      `<title>${previewTitle}</title>`,
      `<meta property="og:title" content="${previewTitle}">`,
      '<meta name="robots" content="noindex, nofollow">',
      '<meta name="referrer" content="no-referrer">',
    ].join(""),
  );
}
