import type { Translation } from "../types.ts";

export default {
  title: "Prova la demo",
  intro:
    "Accedi con uno di questi account. La password è la stessa per tutti: {{password}}.",
  reset:
    "Questa demo viene ripristinata ogni 4 ore; le tue modifiche non vengono conservate.",
  hosting: {
    note: "Ti piace, ma non vuoi gestire un server? In futuro potrebbe arrivare una versione in cloud.",
    link: "Iscriviti alla lista d’attesa",
    url: "https://hootshelf.com/#waitlist",
  },
  signInAs: "Accedi come {{name}}",
  roles: { admin: "Admin", member: "Membro" },
  locked:
    "Gli account demo non si possono modificare. Aggiungi un account tuo per provare questa funzione.",
  full: "Al momento la demo non ha spazio per altri file. Viene ripristinata ogni 4 ore.",
} satisfies Translation<"demo">;
