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
  open: "Öffnen",
  more_one: "{{formatted}} weiteres",
  more_other: "{{formatted}} weitere",
  ebooks_one: "{{formatted}} E-Book",
  ebooks_other: "{{formatted}} E-Books",
  audiobooks_one: "{{formatted}} Hörbuch",
  audiobooks_other: "{{formatted}} Hörbücher",
} satisfies Translation<"activity">;
