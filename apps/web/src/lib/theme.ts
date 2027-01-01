export const themeChoices = ["auto", "light", "dark"] as const;
export type ThemeChoice = (typeof themeChoices)[number];

export const themeStorageKey = "appearance";

/** The page colours behind the browser's own bars: ground in each set. */
export const themeColors = { light: "#eef2ec", dark: "#0b1310" } as const;

/** What was stored, or Automatic for anything that is not a choice. */
export function parseTheme(value: string | null | undefined): ThemeChoice {
  return themeChoices.find((choice) => choice === value) ?? "auto";
}

/** The `data-theme` attribute a choice sets; Automatic sets none. */
export function themeAttribute(choice: ThemeChoice): "light" | "dark" | null {
  return choice === "auto" ? null : choice;
}

/**
 * The colour of the light and of the dark `theme-color` tag for a choice, both
 * that of the open book while it has one.
 */
export function themeColorTags(
  choice: ThemeChoice,
  book: string | null = null,
) {
  if (book) return { light: book, dark: book };
  const light = choice === "dark" ? themeColors.dark : themeColors.light;
  const dark = choice === "light" ? themeColors.light : themeColors.dark;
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

/** The colour of the open book, which stays while the choice changes. */
let bookColor: string | null = null;

function colourBars(doc: ThemeDocument) {
  const choice = parseTheme(doc.documentElement.getAttribute("data-theme"));
  const colors = themeColorTags(choice, bookColor);
  for (const scheme of ["light", "dark"] as const) {
    doc
      .querySelector(`meta[name="theme-color"][data-scheme="${scheme}"]`)
      ?.setAttribute("content", colors[scheme]);
  }
}

/** Puts a book's colour behind the browser's bars, or with null the page's. */
export function setBookColor(
  color: string | null,
  doc: ThemeDocument = document,
) {
  bookColor = color;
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
}
