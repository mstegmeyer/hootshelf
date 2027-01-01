import type { Translation } from "../types.ts";

// "il giorno" keeps the article right before every number: "l'8 ottobre", but
// "il 18 ottobre".
export default {
  title: "Persone",
  addBorrowed: "Aggiungi un libro preso in prestito",
  away: {
    title: "Libri fuori casa",
    overdue: "{{count}} in ritardo",
    empty: "Tutti i libri sono a casa.",
    showAll: "Mostra tutto ({{count}})",
  },
  has: {
    since: "Ha <1>{{title}}</1> dal giorno {{date}}",
    sinceToday: "Ha <1>{{title}}</1> da oggi",
    due: "Ha <1>{{title}}</1> dal giorno {{date}}, da restituire entro il giorno {{due}}",
    dueSinceToday:
      "Ha <1>{{title}}</1> da oggi, da restituire entro il giorno {{due}}",
    overdue_one:
      "Ha <1>{{title}}</1> dal giorno {{date}}, <2>in ritardo: scadeva il giorno {{due}}, {{count}} giorno fa</2>",
    overdue_other:
      "Ha <1>{{title}}</1> dal giorno {{date}}, <2>in ritardo: scadeva il giorno {{due}}, {{count}} giorni fa</2>",
  },
  lentUs: {
    since: "Ti ha prestato <1>{{title}}</1> il giorno {{date}}",
    sinceToday: "Ti ha prestato <1>{{title}}</1> oggi",
    due: "Ti ha prestato <1>{{title}}</1>, da restituire entro il giorno {{due}}",
    overdue_one:
      "Ti ha prestato <1>{{title}}</1>, <2>in ritardo: scadeva il giorno {{due}}, {{count}} giorno fa</2>",
    overdue_other:
      "Ti ha prestato <1>{{title}}</1>, <2>in ritardo: scadeva il giorno {{due}}, {{count}} giorni fa</2>",
  },
  itsPlace: "Il suo posto: {{place}}",
  home: {
    title: "A casa",
    invite: "Invita qualcuno",
    you: "Tu",
    reads: "Legge {{title}}",
    readsNothing: "Ora non legge nulla",
    youRead: "Leggi {{title}}",
    youReadNothing: "Ora non leggi nulla",
  },
  wishes: "Cosa desidera ciascuno",
  noWishes: "Nessuno ha un libro nella lista dei desideri.",
  nothing: "Ora non hanno nulla di tuo",
  returned: {
    everything: "Tutto quello che è tornato",
  },
  person: {
    lend: "Presta un libro a {{name}}",
    delete: "Elimina {{name}}",
    exists: "C’è già qualcuno che si chiama {{name}}",
    renamePress: "{{name}}, rinomina",
    nameEmpty: "Il nome non può essere vuoto.",
  },
  member: {
    finished: "Finiti di recente",
    year: "Tutto quello che {{name}} ha letto nel {{year}}",
    yearYou: "Tutto quello che hai letto nel {{year}}",
  },
  wishlist: {
    title: "La tua lista dei desideri",
    add: "Aggiungi un desiderio",
  },
  history: "Prestato in passato",
} satisfies Translation<"people">;
