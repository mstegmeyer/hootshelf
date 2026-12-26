import type { Translation } from "../types.ts";

export default {
  download: "Downloaden",
  remove: "Van dit apparaat verwijderen",
  share: "Delen…",
  openWith: "Openen met…",
  fileMenu: "Meer voor het {{format}}-bestand",
  downloaded: "Gedownload",
  notDownloaded: "Niet op dit apparaat",
  downloadLabel: "{{format}}-bestand downloaden",
  notification: "“{{title}}” wordt gedownload",
  notificationUntitled: "Er wordt een boek gedownload",
  progress: "Downloaden… {{percent}}%",
  title: "Downloads",
  intro:
    "E-books en luisterboeken op dit apparaat, om zonder verbinding te lezen of te luisteren. Het bestand van elk boek dat je leest, wordt vanzelf gedownload.",
  mobileData: "Downloaden via mobiele data",
  mobileDataHint:
    "Anders worden boeken die je leest alleen via wifi gedownload. Downloads die je zelf start, gebruiken elke verbinding, net als luisteren naar een luisterboek dat niet op dit apparaat staat.",
  files: "Op dit apparaat",
  empty: "Er staan geen gedownloade e-books of luisterboeken op dit apparaat.",
  total: "{{size}} in totaal",
  removeOne: "Verwijderen",
  removeOneLabel: "Download van {{title}} verwijderen",
  removeAll: "Alles verwijderen",
  removeAllTitle: "Alle downloads verwijderen?",
  removeAllText:
    "De bestanden worden van dit apparaat verwijderd en blijven in de bibliotheek. Boeken die je leest, worden niet vanzelf opnieuw gedownload.",
  removeAllSubmit: "Downloads verwijderen",
} satisfies Translation<"downloads">;
