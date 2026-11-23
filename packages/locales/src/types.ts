// The augmentation below only applies to a module that is part of the program.
import type {} from "i18next";

/**
 * One entry per translation namespace. Each English file in
 * `src/en/` adds its own entry, so features never edit a shared file.
 */
// biome-ignore lint/suspicious/noEmptyInterface: filled by module augmentation
export interface Namespaces {}

/** The shape every other language must match for a namespace. */
export type Translation<NS extends keyof Namespaces> = Namespaces[NS];

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: Namespaces;
  }
}
