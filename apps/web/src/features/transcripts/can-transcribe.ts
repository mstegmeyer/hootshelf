export type Obstacle = "noHttps" | "notChrome" | "noGraphics";

/** Why this browser cannot transcribe, or `null` when it can. Checked in this order. */
export async function transcribeObstacle(browser: {
  isSecureContext: boolean;
  userAgentData?: { mobile: boolean; brands: { brand: string }[] };
  gpu?: {
    requestAdapter(): Promise<{
      features: { has(name: string): boolean };
    } | null>;
  };
}): Promise<Obstacle | null> {
  // Plain HTTP hides `userAgentData` and `gpu`, so it has to be told apart first.
  if (!browser.isSecureContext) return "noHttps";
  const { userAgentData, gpu } = browser;
  const isDesktopChrome =
    userAgentData &&
    !userAgentData.mobile &&
    userAgentData.brands.some(({ brand }) => brand === "Google Chrome");
  if (!isDesktopChrome) return "notChrome";
  const adapter = await gpu?.requestAdapter().catch(() => null);
  return adapter?.features.has("shader-f16") ? null : "noGraphics";
}

export const speechLanguages: readonly string[] = [
  "ar",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "ja",
  "ko",
  "nl",
  "pl",
  "pt",
  "vi",
  "zh",
];

/** The book's language as the model calls it, or `null` when it does not know it. */
export function speechLanguage(code: string | null): string | null {
  const language = code?.split("-")[0];
  return language && speechLanguages.includes(language) ? language : null;
}
