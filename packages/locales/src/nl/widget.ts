import type { Translation } from "../types.ts";

export default {
  name: "Nu aan het lezen",
  wideName: "Nu aan het lezen, breed",
  description: "De boeken die je leest of beluistert.",
  signedOut: "Log in bij Hootshelf om te zien wat je aan het lezen bent.",
  empty: "Je bent nergens in bezig. Begin aan een boek in Hootshelf.",
  pageOf: "Pagina {{page}} van {{total}}",
  page: "Pagina {{page}}",
  left: "Nog {{time}}",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Jouw boek",
    reading: "Pagina 96 van 240",
    listening: "Nog 2 u 10 min",
  },
  notStarted: "Nog niet begonnen",
} satisfies Translation<"widget">;
