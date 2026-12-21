import type { Translation } from "../types.ts";

export default {
  name: "Gerade dabei",
  description: "Die Bücher, die du gerade liest oder hörst.",
  signedOut: "Öffne Hootshelf, um zu sehen, was du liest.",
  empty: "Gerade kein Buch. Fang eins in Hootshelf an.",
  pageOf: "Seite {{page}} von {{total}}",
  page: "Seite {{page}}",
  left: "Noch {{time}}",
  notStarted: "Noch nicht angefangen",
} satisfies Translation<"widget">;
