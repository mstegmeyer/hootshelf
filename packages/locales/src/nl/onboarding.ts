import type { Translation } from "../types.ts";

export default {
  title: "Aan de slag",
  intro:
    "In een paar stappen heeft het hele huishouden iets aan de bibliotheek.",
  hide: "Verbergen",
  done: "Gedaan",
  steps: {
    people: {
      title: "Voeg je huisgenoten toe",
      text: "Iedereen krijgt een eigen login, leeslijst en statistieken.",
    },
    places: {
      title: "Maak je kamers en planken aan",
      text: "Zo kan iedereen vinden waar een boek staat.",
    },
    books: {
      title: "Voeg je eerste boeken toe",
      text: "Typ een ISBN of zoek op titel.",
    },
    phone: {
      title: "Scan barcodes met de mobiele app",
      text: "De snelste manier om een hele plank toe te voegen.",
    },
  },
} satisfies Translation<"onboarding">;
