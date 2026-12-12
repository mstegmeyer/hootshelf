import type { Translation } from "../types.ts";

export default {
  close: "Schließen",
  contents: "Inhalt",
  cannotOpen: "Dieses E-Book lässt sich auf diesem Gerät nicht öffnen.",
  percent: "{{percent}} %",
  pageOf: "{{page}} von {{count}}",
  pagesOf: "{{first}}–{{last}} von {{count}}",
  pageLine: "Seite {{page}} von {{count}}",
  pagesLeft_one: "Noch {{count}} Seite im Kapitel",
  pagesLeft_other: "Noch {{count}} Seiten im Kapitel",
  leftInChapter_one: "Noch {{count}} im Kapitel",
  leftInChapter_other: "Noch {{count}} im Kapitel",
  backToPage: "Zurück zu Seite {{page}}",
  backToPercent: "Zurück zu {{percent}} %",
  position: "Stelle im Buch",
} satisfies Translation<"reader">;
