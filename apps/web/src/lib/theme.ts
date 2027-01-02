export const themeChoices = ["auto", "light", "dark"] as const;
export type ThemeChoice = (typeof themeChoices)[number];

export const themeStorageKey = "appearance";

/** The colours of `styles.css` that a page can have at its edges, in each set. */
export const pageColors = {
  ground: { light: "#eef2ec", dark: "#0b1310" },
  surface: { light: "#ffffff", dark: "#121c18" },
} as const;

/** The colour of the room without a book. */
export const pine = "#0f3529";

/**
 * What stands at the edges of the window. The browser's own bars go on in that
 * colour by the `theme-color` tags, and by that of <body> in `styles.css` what
 * shows where somebody scrolls past the end of the page.
 */
const edges = {
  page: pageColors.ground as { light: string; dark: string },
  /** In a wide window the frame stands before the page, in the room's colour. */
  isFramed: false,
  room: pine as string,
};

/** What was stored, or Automatic for anything that is not a choice. */
export function parseTheme(value: string | null | undefined): ThemeChoice {
  return themeChoices.find((choice) => choice === value) ?? "auto";
}

/** The `data-theme` attribute a choice sets; Automatic sets none. */
export function themeAttribute(choice: ThemeChoice): "light" | "dark" | null {
  return choice === "auto" ? null : choice;
}

/** The colour of the light and of the dark `theme-color` tag for a choice. */
export function themeColorTags(choice: ThemeChoice, page = edges.page) {
  const light = choice === "dark" ? page.dark : page.light;
  const dark = choice === "light" ? page.light : page.dark;
  return { light, dark };
}

type ThemeDocument = {
  documentElement: Pick<
    HTMLElement,
    "getAttribute" | "setAttribute" | "removeAttribute"
  >;
  querySelector(
    selector: string,
  ): { setAttribute(n: string, v: string): void } | null;
};

function colourBars(doc: ThemeDocument) {
  const choice = parseTheme(doc.documentElement.getAttribute("data-theme"));
  const colors = themeColorTags(choice);
  for (const scheme of ["light", "dark"] as const) {
    doc
      .querySelector(`meta[data-scheme="${scheme}"]`)
      ?.setAttribute("content", colors[scheme]);
  }
  doc
    .querySelector("meta[data-frame]")
    ?.setAttribute("content", edges.isFramed ? edges.room : "");
}

/** Says what stands at the edges of the window now; the rest stays as it was. */
export function setEdges(
  change: Partial<typeof edges>,
  doc: ThemeDocument = document,
) {
  Object.assign(edges, change);
  colourBars(doc);
}

/** Puts a choice on the page. `public/theme.js` repeats this before React renders. */
export function applyTheme(choice: ThemeChoice, doc: ThemeDocument = document) {
  const attribute = themeAttribute(choice);
  if (attribute) {
    doc.documentElement.setAttribute("data-theme", attribute);
  } else {
    doc.documentElement.removeAttribute("data-theme");
  }
  colourBars(doc);
}

export function storedTheme(storage: Pick<Storage, "getItem"> = localStorage) {
  try {
    return parseTheme(storage.getItem(themeStorageKey));
  } catch {
    return "auto";
  }
}

const themeListeners = new Set<() => void>();

export function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

export function saveTheme(
  choice: ThemeChoice,
  storage: Pick<Storage, "setItem" | "removeItem"> = localStorage,
) {
  try {
    if (choice === "auto") storage.removeItem(themeStorageKey);
    else storage.setItem(themeStorageKey, choice);
  } catch {
    // A browser that keeps nothing still shows the choice until the page closes.
  }
  applyTheme(choice);
  for (const listener of themeListeners) listener();
}
