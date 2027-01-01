import type { Translation } from "../types.ts";

export default {
  add: "Buch verleihen oder Person hinzufügen",
  addBorrowed: "Geliehenes Buch hinzufügen",
  addPerson: "Jemanden hinzufügen",
  nothingAway: "Nichts ist verliehen, und nichts hier gehört jemand anderem.",
  before: {
    title: "Leute, denen du schon etwas geliehen hast",
    last: "zuletzt im {{month}}",
    lastOn: "letzte Ausleihe {{date}}",
    never: "noch keine Ausleihe",
  },
  contact: {
    lend: "{{name}} ein Buch leihen",
    delete: "{{name}} löschen",
    exists: "Es gibt schon jemanden mit dem Namen {{name}}",
    gone: "Diese Person ist nicht mehr in deiner Liste.",
  },
  member: {
    finished: "Zuletzt beendet",
    year: "Alles, was {{name}} {{year}} gelesen hat",
    gone: "Diese Person gehört nicht mehr zu deinem Haushalt.",
  },
  wishlist: {
    title: "Deine Wunschliste",
    explain:
      "Was du gern geschenkt bekämst. Andere öffnen sie ohne eigenes Konto.",
  },
  history: "Frühere Ausleihen",
} satisfies Translation<"phone-people">;
