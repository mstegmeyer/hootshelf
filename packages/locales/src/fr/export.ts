import type { Translation } from "../types.ts";

export default {
  title: "Exporter en CSV",
  description:
    "Téléchargez le catalogue du foyer ou votre propre historique de lecture en fichiers CSV (UTF-8), lisibles par tous les tableurs.",
  library: {
    download: "Bibliothèque (CSV)",
  },
  reading: {
    download: "Historique de lecture (CSV)",
  },
} satisfies Translation<"export">;
