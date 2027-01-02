export type ReaderTheme = "light" | "sepia" | "dark";
export type ReaderTypeface = "book" | "literata" | "system";

export type ReaderSettings = {
  textSize: number;
  theme: ReaderTheme;
  typeface: ReaderTypeface;
};

export type ReaderPalette = {
  page: string;
  ink: string;
  muted: string;
  accent: string;
  surface: string;
  border: string;
  colorScheme: "light" | "dark";
};

export const textSizes = { min: 0.8, max: 2, step: 0.1 } as const;
export const readerThemes: readonly ReaderTheme[] = ["light", "sepia", "dark"];
export const readerTypefaces: readonly ReaderTypeface[] = [
  "book",
  "literata",
  "system",
];

export const settingsKey = "reader.settings";

export const defaultReaderSettings: ReaderSettings = {
  textSize: 1,
  theme: "light",
  typeface: "book",
};

/** Matches the phone reader's palettes (`apps/mobile/src/features/shell/palette.ts`). */
export const readerPalettes: Record<ReaderTheme, ReaderPalette> = {
  light: {
    page: "#fbfbf9",
    ink: "#1b1e1c",
    muted: "#5a615c",
    accent: "#1f6b52",
    surface: "#ffffff",
    border: "#e2e4de",
    colorScheme: "light",
  },
  sepia: {
    page: "#f4ecd8",
    ink: "#5f4b32",
    muted: "#8b7456",
    accent: "#1f6b52",
    surface: "#f8f2e4",
    border: "#e0d4b8",
    colorScheme: "light",
  },
  dark: {
    page: "#1b1e1c",
    ink: "#e8e9e4",
    muted: "#a2a8a3",
    accent: "#7cc3a5",
    surface: "#242826",
    border: "#3a3f3c",
    colorScheme: "dark",
  },
};

/** The app's danger colour follows the app's theme, not the reader's. */
export const dangerOn = (palette: ReaderPalette) =>
  palette.colorScheme === "dark" ? "#f08080" : "#9b2c2c";

export function normalizeTextSize(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultReaderSettings.textSize;
  }
  const rounded = Math.round(value * 10) / 10;
  return Math.min(textSizes.max, Math.max(textSizes.min, rounded));
}

export function parseReaderSettings(
  stored: string | null,
  fallbackTheme: ReaderTheme = "light",
): ReaderSettings {
  const fallback: ReaderSettings = {
    ...defaultReaderSettings,
    theme: fallbackTheme,
  };
  if (stored === null) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return fallback;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return fallback;
  }
  const obj = parsed as Record<string, unknown>;
  return {
    textSize: normalizeTextSize(obj.textSize),
    theme: readerThemes.find((t) => t === obj.theme) ?? fallback.theme,
    typeface:
      readerTypefaces.find((t) => t === obj.typeface) ?? fallback.typeface,
  };
}

/** Detects the current app theme so a first-time reader matches dark mode. */
export function appDefaultReaderTheme(): ReaderTheme {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark") return "dark";
  if (attr === "light") return "light";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/**
 * Collects `@font-face` rules for `Literata Variable` from the host document's
 * stylesheets so the EPUB iframe can render the bundled font.
 */
export function collectLiterataFontFaces(): string {
  if (typeof document === "undefined") return "";
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let cssRules: CSSRuleList;
    try {
      cssRules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(cssRules)) {
      if (
        rule instanceof CSSFontFaceRule &&
        rule.cssText.toLowerCase().includes("literata")
      ) {
        // Resolve relative url(...) against the stylesheet's href so it works inside blob/srcdoc iframes.
        const base = sheet.href ?? document.baseURI;
        const resolved = rule.cssText.replace(
          /url\((['"]?)([^'")]+)\1\)/g,
          (_match, quote: string, url: string) => {
            try {
              return `url(${quote}${new URL(url, base).href}${quote})`;
            } catch {
              return `url(${quote}${url}${quote})`;
            }
          },
        );
        rules.push(resolved);
      }
    }
  }
  return rules.join("\n");
}

const fontFamilyFor: Record<ReaderTypeface, string | null> = {
  book: null,
  literata: '"Literata Variable", Georgia, serif',
  system:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

/** Builds the stylesheet injected into the EPUB's document by `foliate-js`. */
export function readerCss(settings: ReaderSettings, fontFaces = ""): string {
  const palette = readerPalettes[settings.theme];
  const family = fontFamilyFor[settings.typeface];
  const percent = Math.round(settings.textSize * 100);
  return `
    ${settings.typeface === "literata" ? fontFaces : ""}
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
      --theme-bg-color: ${palette.page};
      color-scheme: ${palette.colorScheme};
      background: ${palette.page} !important;
      color: ${palette.ink} !important;
      font-size: ${percent}% !important;
    }
    body {
      background: ${palette.page} !important;
      color: ${palette.ink} !important;
      ${family ? `font-family: ${family} !important;` : ""}
    }
    ${family ? `p, li, blockquote, dd, div, span { font-family: ${family} !important; }` : ""}
    a:link, a:visited {
      color: ${palette.accent} !important;
    }
    p, li, blockquote, dd {
      line-height: 1.55;
      widows: 2;
      orphans: 2;
    }
    img, svg {
      max-width: 100%;
    }
  `;
}
