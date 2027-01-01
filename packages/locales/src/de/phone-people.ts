import type { Translation } from "../types.ts";

export default {
  add: "Buch verleihen oder Person hinzufügen",
  addBorrowed: "Geliehenes Buch hinzufügen",
  addPerson: "Jemanden hinzufügen",
  nothingAway: "Nichts ist verliehen, und nichts hier gehört jemand anderem.",
  person: {
    has_one: "hat {{count}} Buch",
    has_other: "hat {{count}} Bücher",
    lentYou_one: "hat dir {{count}} Buch geliehen",
    lentYou_other: "hat dir {{count}} Bücher geliehen",
  },
  card: {
    sinceToday: "Seit heute",
    late_one: "{{count}} Tag zu spät",
    late_other: "{{count}} Tage zu spät",
    itsPlace: "Gehört nach: {{place}}",
    noPlace: "Hat noch keinen Ort",
    hasItAgain: "{{name}} hat es wieder",
  },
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
