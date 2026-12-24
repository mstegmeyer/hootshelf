import type { Translation } from "../types.ts";

export default {
  title: "Exporteren als csv",
  description:
    "Download de catalogus van het huishouden of je eigen leesgeschiedenis als csv-bestand (UTF-8) voor elk spreadsheetprogramma.",
  library: {
    download: "Bibliotheek (csv)",
  },
  reading: {
    download: "Leesgeschiedenis (csv)",
  },
} satisfies Translation<"export">;
