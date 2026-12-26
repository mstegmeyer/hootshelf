import type { Translation } from "../types.ts";

export default {
  menu: "Transcript…",
  title: "Transcript",
  intro:
    "Met een transcript kun je in dit luisterboek een zin zoeken en vanaf daar luisteren.",
  format:
    "Upload een WebVTT-bestand (.vtt), zoals whisper.cpp en de meeste programma’s het maken: één voor het hele luisterboek, of één voor elk bestand ervan.",
  upload: "Transcript uploaden",
  uploadAnother: "Een ander uploaden",
  added_one: "Toegevoegd op {{date}} · {{formatted}} regel",
  added_other: "Toegevoegd op {{date}} · {{formatted}} regels",
  noCopy:
    "Het staat alleen in de database van Hootshelf: naast de audio heeft een ander bestand al de naam die het nodig heeft, of er kan niet in de map worden geschreven.",
  download: "Downloaden (VTT)",
  remove: "Verwijderen",
  removeTitle: "Het transcript verwijderen?",
  removeText:
    "Niemand kan dan nog een zin in dit luisterboek zoeken. Het luisterboek blijft.",
  chosen: "Klopt dit?",
  wholeBook: "Hele luisterboek",
  lines_one: "{{formatted}} regel",
  lines_other: "{{formatted}} regels",
  noLines: "geen regels",
  replaces: "Dit vervangt het huidige transcript.",
  save: "Transcript opslaan",
  chooseOthers: "Andere bestanden kiezen",
  saved: "Transcript opgeslagen",
  refused: {
    unknownLength:
      "Hootshelf kon niet lezen hoe lang “{{track}}” duurt, dus de tijden daarna zouden niet kloppen. Dit luisterboek kan geen transcript krijgen.",
    wrongNumber_one:
      "Dit luisterboek heeft één bestand en je hebt er {{files}} gekozen. Kies één transcript.",
    wrongNumber_other:
      "Dit luisterboek heeft {{formatted}} bestanden en je hebt er {{files}} gekozen. Kies één transcript voor alles, of één per bestand.",
    notWebVtt: "“{{file}}” is geen WebVTT-bestand.",
    noLines: "“{{file}}” heeft geen regels.",
    afterEnd:
      "“{{file}}” heeft een regel op {{start}}, maar de audio eindigt op {{end}}. Hoort het bij een ander luisterboek?",
    replaced:
      "Dit luisterboek is intussen vervangen. Sluit dit venster en probeer het opnieuw.",
    tooLarge: "Deze bestanden zijn te groot.",
  },
  replaceAudiobook:
    "Als er een transcript is, wordt dat ook verwijderd, tenzij de nieuwe bestanden er een meebrengen.",
  search: "In luisterboek zoeken",
  searchField: "Een zin die je nog weet",
  searchAll: "In luisterboeken zoeken",
  inAudiobooks: "In luisterboeken",
  showAll: "Alles tonen",
  nothing: "Geen zin gevonden.",
  typeMore: "Typ minstens drie letters.",
  tooMany:
    "Dit zijn de eerste {{formatted}}. Voeg een woord toe om er minder te zien.",
  playFrom: "Afspelen vanaf {{time}}",
} satisfies Translation<"transcripts">;
