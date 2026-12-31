const hintLinks = 'link[rel~="preconnect" i], link[rel~="dns-prefetch" i]';

const neverADocument = /^(text\/css|image\/(?!svg)|font\/|audio\/|video\/)/i;

function removeHints(root: Document | DocumentFragment): boolean {
  const hints = root.querySelectorAll(hintLinks);
  for (const hint of hints) hint.remove();
  let removed = hints.length > 0;
  for (const template of root.querySelectorAll("template")) {
    removed = removeHints(template.content) || removed;
  }
  for (const frame of root.querySelectorAll("iframe[srcdoc]")) {
    const inside = new DOMParser().parseFromString(
      frame.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    if (!removeHints(inside)) continue;
    frame.setAttribute("srcdoc", inside.documentElement.outerHTML);
    removed = true;
  }
  return removed;
}

/**
 * A book's file without the hints that make the browser connect to another
 * server, which no content policy stops. Files without one stay as they are.
 */
export async function withoutConnectionHints(
  data: string | Blob,
  type: string,
): Promise<string | Blob> {
  if (neverADocument.test(type)) return data;
  const doc = new DOMParser().parseFromString(
    typeof data === "string" ? data : await data.text(),
    /xml/i.test(type) ? "application/xml" : "text/html",
  );
  return removeHints(doc) ? new XMLSerializer().serializeToString(doc) : data;
}
