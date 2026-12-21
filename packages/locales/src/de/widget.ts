import type { Translation } from "../types.ts";

export default {
  name: "Gerade dabei",
  wideName: "Gerade dabei, breit",
  description: "Die Bücher, die du gerade liest oder hörst.",
  signedOut: "Melde dich in Hootshelf an, um zu sehen, was du liest.",
  empty: "Gerade kein Buch. Fang eins in Hootshelf an.",
  pageOf: "Seite {{page}} von {{total}}",
  page: "Seite {{page}}",
  left: "Noch {{time}}",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Dein Buch",
    reading: "Seite 96 von 240",
    listening: "Noch 2 Std. 10 Min.",
  },
  notStarted: "Noch nicht angefangen",
} satisfies Translation<"widget">;
