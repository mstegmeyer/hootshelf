import type { Translation } from "../types.ts";

export default {
  running: {
    transcript: "Transkript entsteht",
    import: "Import läuft",
    upload: "Wird hochgeladen",
  },
  done: {
    transcript: "Transkript ist fertig",
    import: "Import ist fertig",
    upload: "Hochladen ist fertig",
  },
  failed: {
    transcript: "Transkript abgebrochen",
    import: "Import abgebrochen",
    upload: "Hochladen abgebrochen",
  },
  more_one: "{{formatted}} weiteres",
  more_other: "{{formatted}} weitere",
  toDecide_one: "{{formatted}} offen",
  toDecide_other: "{{formatted}} offen",
  newBooks_one: "{{formatted}} neues Buch",
  newBooks_other: "{{formatted}} neue Bücher",
  reading_one: "{{formatted}} Leseeintrag",
  reading_other: "{{formatted}} Leseeinträge",
  ebooks_one: "{{formatted}} E-Book",
  ebooks_other: "{{formatted}} E-Books",
  audiobooks_one: "{{formatted}} Hörbuch",
  audiobooks_other: "{{formatted}} Hörbücher",
} satisfies Translation<"activity">;
