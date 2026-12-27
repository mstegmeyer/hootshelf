import { type SpeechModel, speechModels } from "./speech-models.ts";

export type Obstacle = "noHttps" | "noGraphics";

type Device = { userAgent: string; maxTouchPoints: number };

// iPads say they are Macs, and no Mac has a touch screen.
export const isPhoneOrTablet = ({ userAgent, maxTouchPoints }: Device) =>
  /Android|iPhone|iPad/.test(userAgent) ||
  (userAgent.includes("Macintosh") && maxTouchPoints > 1);

/** The models that run in this browser, the best first, or why none does. */
export async function usableModels(
  browser: Device & {
    isSecureContext: boolean;
    gpu?: {
      requestAdapter(): Promise<{
        features: { has(name: string): boolean };
      } | null>;
    };
  },
  models = speechModels,
): Promise<SpeechModel[] | Obstacle> {
  // Plain HTTP hides `gpu`, so it has to be told apart first.
  if (!browser.isSecureContext) return "noHttps";
  const adapter = await browser.gpu?.requestAdapter().catch(() => null);
  if (!adapter) return "noGraphics";
  const isPhone = isPhoneOrTablet(browser);
  const usable = models.filter(
    ({ gpuFeatures, runsOnPhones }) =>
      (runsOnPhones || !isPhone) &&
      gpuFeatures.every((feature) => adapter.features.has(feature)),
  );
  return usable.length > 0 ? usable : "noGraphics";
}

/** The book's language as the models call it, or `null` when none knows it. */
export function speechLanguage(
  code: string | null,
  models: readonly SpeechModel[],
): string | null {
  const language = code?.split("-")[0];
  return language && models.some((model) => model.languages.includes(language))
    ? language
    : null;
}
