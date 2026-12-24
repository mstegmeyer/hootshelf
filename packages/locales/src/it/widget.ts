import type { Translation } from "../types.ts";

export default {
  name: "Letture in corso",
  wideName: "Letture in corso, formato largo",
  description: "I libri che stai leggendo o ascoltando.",
  signedOut: "Accedi a Hootshelf per vedere cosa stai leggendo.",
  empty: "Nessuna lettura in corso. Inizia un libro in Hootshelf.",
  pageOf: "Pagina {{page}} di {{total}}",
  page: "Pagina {{page}}",
  left: "Ancora {{time}}",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Il tuo libro",
    reading: "Pagina 96 di 240",
    listening: "Ancora 2 h 10 min",
  },
  notStarted: "Non ancora iniziato",
} satisfies Translation<"widget">;
