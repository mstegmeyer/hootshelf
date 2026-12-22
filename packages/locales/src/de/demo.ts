import type { Translation } from "../types.ts";

export default {
  title: "Demo ausprobieren",
  intro:
    "Melde dich mit einem dieser Konten an. Das Passwort für alle lautet {{password}}.",
  reset:
    "Diese Demo wird alle 4 Stunden zurückgesetzt; deine Änderungen bleiben nicht erhalten.",
  hosting: {
    note: "Gefällt dir, aber du willst keinen Server betreiben? Vielleicht gibt es bald eine gehostete Version.",
    link: "Auf die Warteliste",
    url: "https://stegmeyer.dev/hootshelf/#waitlist",
  },
  signInAs: "Als {{name}} anmelden",
  roles: { admin: "Admin", member: "Mitglied" },
  locked:
    "Demo-Konten lassen sich nicht ändern. Lege ein eigenes Konto an, um das auszuprobieren.",
  full: "Die Demo hat gerade keinen Platz mehr für weitere Dateien. Sie wird alle 4 Stunden zurückgesetzt.",
} satisfies Translation<"demo">;
