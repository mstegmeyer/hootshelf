import type { Translation } from "../types.ts";

export default {
  title: "Exportar como CSV",
  description:
    "Descarga el catálogo del hogar o tu historial de lectura como archivos CSV en UTF-8 para cualquier hoja de cálculo.",
  library: {
    download: "Biblioteca (CSV)",
  },
  reading: {
    download: "Historial de lectura (CSV)",
  },
} satisfies Translation<"export">;
