import type { Translation } from "../types.ts";

export default {
  setup: {
    title: "Configura la tua biblioteca",
    intro:
      "Crea l’account amministratore. Potrai aggiungere in seguito le altre persone di casa.",
    submit: "Crea account",
    firstBook: "Ti diamo il benvenuto, {{name}}. Qual è il tuo primo libro?",
    later: "Più tardi",
    openLibrary: "Apri la biblioteca",
  },
  login: {
    title: "Accedi",
    intro: "Accedi alla biblioteca di casa.",
    submit: "Accedi",
    invalid: "L’e-mail o la password non è corretta.",
    forgot:
      "Hai dimenticato la password? Chiedi a chi gestisce questa biblioteca di reimpostarla.",
  },
} satisfies Translation<"auth">;
