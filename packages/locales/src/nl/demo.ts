import type { Translation } from "../types.ts";

export default {
  title: "Probeer de demo",
  intro: "Kies een persoon en kijk rond. Je hebt geen wachtwoord nodig.",
  reset:
    "Deze demo wordt elke 4 uur teruggezet; je wijzigingen blijven niet bewaard.",
  hosting: {
    note: "Bevalt het, maar wil je geen eigen server draaien? Misschien komt er een gehoste versie.",
    link: "Zet me op de wachtlijst",
    url: "https://hootshelf.com/#waitlist",
  },
  signInAs: "Inloggen als {{name}}",
  roles: { admin: "Beheerder", member: "Lid" },
  locked:
    "Demo-accounts kun je niet wijzigen. Voeg een eigen account toe om dit te proberen.",
  full: "De demo heeft nu geen ruimte voor meer bestanden. Elke 4 uur wordt alles teruggezet.",
} satisfies Translation<"demo">;
