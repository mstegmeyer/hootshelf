import type { Translation } from "../types.ts";

export default {
  title: "Per iniziare",
  intro: "Bastano pochi passi perché la biblioteca sia utile a tutta la casa.",
  hide: "Nascondi",
  done: "Fatto",
  steps: {
    people: {
      title: "Aggiungi chi vive con te",
      text: "Ogni persona ha il proprio accesso, la propria lista di lettura e le proprie statistiche.",
    },
    places: {
      title: "Crea le tue stanze e i tuoi scaffali",
      text: "Così chiunque può trovare dove sta un libro.",
    },
    books: {
      title: "Aggiungi i tuoi primi libri",
      text: "Digita un ISBN o cerca per titolo.",
    },
    phone: {
      title: "Installa l’app mobile per scansionare i codici a barre",
      text: "Il modo più rapido per aggiungere un intero scaffale.",
    },
  },
} satisfies Translation<"onboarding">;
