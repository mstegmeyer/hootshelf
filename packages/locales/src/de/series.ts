import type { Translation } from "../types.ts";

export default {
  series: "Reihe",
  any: "Alle Reihen",
  none: "Keine Reihe",
  number: "Band",
  placeholder: "Reihe wählen oder anlegen",
  clear: "Reihe entfernen",
  create: "„{{name}}“ anlegen",
  bookOf: "Band {{position}} von <1>{{name}}</1>",
  partOf: "Teil von <1>{{name}}</1>",
  bookNumber: "Band {{position}}",
  missingVolume: "Band {{position}} · nicht in der Bibliothek",
  exists: "Es gibt schon eine Reihe mit diesem Namen.",
  notEmpty: "Entferne zuerst alle Bücher aus dieser Reihe.",
  suggested: "Vorschlag:",
} satisfies Translation<"series">;
