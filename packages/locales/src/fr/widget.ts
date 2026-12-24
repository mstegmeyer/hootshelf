import type { Translation } from "../types.ts";

export default {
  name: "Lectures en cours",
  wideName: "Lectures en cours, format large",
  description: "Les livres que vous lisez ou écoutez en ce moment.",
  signedOut: "Connectez-vous à Hootshelf pour voir ce que vous lisez.",
  empty: "Aucun livre en cours. Commencez-en un dans Hootshelf.",
  pageOf: "Page {{page}} sur {{total}}",
  page: "Page {{page}}",
  left: "Il reste {{time}}",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Votre livre",
    reading: "Page 96 sur 240",
    listening: "Il reste 2 h 10 min",
  },
  notStarted: "Pas encore commencé",
} satisfies Translation<"widget">;
