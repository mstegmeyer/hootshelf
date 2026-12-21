import type { Translation } from "../types.ts";

export default {
  title: "Als CSV exportieren",
  description:
    "Lade den Katalog des Haushalts oder deinen eigenen Leseverlauf als UTF-8-CSV-Dateien für jede Tabellenkalkulation herunter.",
  library: {
    download: "Bibliothek (CSV)",
  },
  reading: {
    download: "Leseverlauf (CSV)",
  },
} satisfies Translation<"export">;
