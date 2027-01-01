import type { Translation } from "../types.ts";

export default {
  add: "Presta un libro o aggiungi qualcuno",
  addBorrowed: "Aggiungi un libro preso in prestito",
  addPerson: "Aggiungi qualcuno",
  nothingAway: "Nulla è in prestito, e nulla qui appartiene a qualcun altro.",
  person: {
    has_one: "ha {{count}} libro",
    has_other: "ha {{count}} libri",
    lentYou_one: "ti ha prestato {{count}} libro",
    lentYou_other: "ti ha prestato {{count}} libri",
  },
  card: {
    sinceToday: "Da oggi",
    late_one: "{{count}} giorno di ritardo",
    late_other: "{{count}} giorni di ritardo",
    itsPlace: "Il suo posto: {{place}}",
    noPlace: "Non ha ancora un posto",
    hasItAgain: "{{name}} lo ha di nuovo",
  },
  before: {
    title: "Persone a cui hai già prestato qualcosa",
    last: "l’ultima volta: {{month}}",
    lastOn: "ultimo prestito: {{date}}",
    never: "ancora nessun prestito",
  },
  contact: {
    lend: "Presta un libro a {{name}}",
    delete: "Elimina {{name}}",
    exists: "Esiste già qualcuno che si chiama {{name}}",
    gone: "Questa persona non è più nella tua lista.",
  },
  member: {
    finished: "Finiti di recente",
    year: "Tutto ciò che {{name}} ha letto nel {{year}}",
    gone: "Questa persona non è più tra chi vive con te.",
  },
  wishlist: {
    title: "La tua lista dei desideri",
    explain: "Ciò che vorresti ricevere in regalo. Si apre senza un account.",
  },
  history: "Prestiti precedenti",
} satisfies Translation<"phone-people">;
