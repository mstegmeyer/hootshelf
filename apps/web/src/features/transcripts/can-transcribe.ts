export type Obstacle = "noHttps" | "notComputer" | "noGraphics";

// iPads say they are Macs, and no Mac has a touch screen.
const isPhoneOrTablet = (userAgent: string, maxTouchPoints: number) =>
  /Android|iPhone|iPad/.test(userAgent) ||
  (userAgent.includes("Macintosh") && maxTouchPoints > 1);

/** Why this browser cannot transcribe, or `null` when it can. Checked in this order. */
export async function transcribeObstacle(browser: {
  isSecureContext: boolean;
  userAgent: string;
  maxTouchPoints: number;
  gpu?: {
    requestAdapter(): Promise<{
      features: { has(name: string): boolean };
    } | null>;
  };
}): Promise<Obstacle | null> {
  // Plain HTTP hides `gpu`, so it has to be told apart first.
  if (!browser.isSecureContext) return "noHttps";
  const { userAgent, maxTouchPoints, gpu } = browser;
  if (isPhoneOrTablet(userAgent, maxTouchPoints)) return "notComputer";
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
