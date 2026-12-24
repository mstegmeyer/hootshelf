import type { Translation } from "../types.ts";

export default {
  title: "Esporta in CSV",
  description:
    "Scarica il catalogo di casa o la tua cronologia di lettura in file CSV UTF-8, adatti a qualsiasi foglio di calcolo.",
  library: {
    download: "Biblioteca (CSV)",
  },
  reading: {
    download: "Cronologia di lettura (CSV)",
  },
} satisfies Translation<"export">;
