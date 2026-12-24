import { z } from "@hono/zod-openapi";
import { type Language, languages } from "@hootshelf/locales/web";
import type { Db } from "../../db/client.ts";
import { deleteMeta, getMeta, setMeta } from "../../db/meta.ts";

const defaultKey = "users.defaultLanguage";

/** Null leaves the language to the browser. */
export const LanguageChoice = z.object({
  language: z
    .enum(Object.keys(languages) as [Language, ...Language[]])
    .nullable(),
});

/** In answers any code can appear, so that a new language breaks no client. */
export const LanguageCode = z.string().nullable().openapi({
  description:
    "The language of the web app, as an ISO 639-1 code; null follows the browser",
});

/** The language people start with when an admin adds them. */
export const defaultLanguage = (db: Db) => getMeta(db, defaultKey) ?? null;

export function setDefaultLanguage(db: Db, language: Language | null) {
  if (language) setMeta(db, defaultKey, language);
  else deleteMeta(db, defaultKey);
}
