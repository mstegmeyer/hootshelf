import type { Translation } from "../types.ts";

export default {
  title: "Añadir libro compartido",
  checkingLink: "Comprobando el enlace…",
  isbnNotFound: "El ISBN {{isbn}} no aparece en ningún catálogo.",
  nothingUsable:
    "En lo que se compartió no parece haber ningún libro ni enlace.",
  offlineNoIsbn:
    "Este enlace no contiene ningún ISBN. Conéctate al servidor para consultarlo o compártelo de nuevo cuando vuelvas a tener conexión.",
  offlineKeep: "Guardar para después",
} satisfies Translation<"share">;
