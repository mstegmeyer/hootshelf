import type { Translation } from "../types.ts";

export default {
  setup: {
    title: "Je bibliotheek instellen",
    intro:
      "Maak het beheerdersaccount aan. Daarna kun je de andere leden van je huishouden toevoegen.",
    submit: "Account aanmaken",
    firstBook: "Welkom, {{name}}. Wat is je eerste boek?",
    later: "Later",
    openLibrary: "Bibliotheek openen",
  },
  login: {
    title: "Inloggen",
    intro: "Log in bij de bibliotheek van je huishouden.",
    submit: "Inloggen",
    invalid: "Het e-mailadres of wachtwoord is onjuist.",
    forgot:
      "Wachtwoord vergeten? Vraag degene die deze bibliotheek beheert om het opnieuw in te stellen.",
  },
} satisfies Translation<"auth">;
