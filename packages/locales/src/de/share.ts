import type { Translation } from "../types.ts";

export default {
  title: "Geteiltes Buch hinzufügen",
  checkingLink: "Link wird geprüft…",
  isbnNotFound: "Keiner der Kataloge kennt die ISBN {{isbn}}.",
  nothingUsable: "Im geteilten Inhalt wurde kein Buch und kein Link gefunden.",
  offlineNoIsbn:
    "Dieser Link enthält keine ISBN. Verbinde dich mit dem Server, um ihn nachzuschlagen, oder teile ihn erneut, sobald du wieder online bist.",
  offlineKeep: "Für später merken",
} satisfies Translation<"share">;
