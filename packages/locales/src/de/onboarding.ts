import type { Translation } from "../types.ts";

export default {
  title: "Erste Schritte",
  intro:
    "Mit ein paar Schritten wird die Bibliothek für den ganzen Haushalt nützlich.",
  hide: "Ausblenden",
  done: "Erledigt",
  steps: {
    people: {
      title: "Füge die Menschen hinzu, mit denen du wohnst",
      text: "Alle bekommen eine eigene Anmeldung, Leseliste und Statistik.",
    },
    places: {
      title: "Lege deine Räume und Regale an",
      text: "Damit alle finden, wo ein Buch steht.",
    },
    books: {
      title: "Füge deine ersten Bücher hinzu",
      text: "Gib eine ISBN ein oder suche nach dem Titel.",
    },
    phone: {
      title: "Hol dir die Handy-App zum Scannen von Barcodes",
      text: "Der schnellste Weg, ein ganzes Regal zu erfassen.",
    },
  },
} satisfies Translation<"onboarding">;
