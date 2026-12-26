import type { Translation } from "../types.ts";

export default {
  demoNotice: "In de demo kun je de patronen niet wijzigen.",
  layouts: {
    label: "Indeling",
    title: "Auteur / Titel",
    series: "Auteur / Serie / Titel",
    flat: "Geen auteursmappen",
    own: "Eigen patronen",
  },
  ownHint: "Samengesteld uit woorden zoals {author} en {title}",
  withoutSeries: "Zonder serie: {{path}}",
  fields: {
    ebook: "E-books",
    audiobook: "Luisterboeken in één bestand",
    tracks: "Luisterboeken in meerdere bestanden",
  },
  insertWord: "Woord invoegen",
  wordsOpen:
    "De lijst met woorden is open. Druk op pijl-omlaag om er een te kiezen.",
  wordsHint:
    "Heeft een boek geen serie, dan vervallen {series} en {number - }, inclusief het streepje.",
  preview: "Voorbeeld",
  hidePreview: "Voorbeeld verbergen",
  noSeries: "(geen serie)",
  more: "en nog {{count}}",
  move: {
    ebooks_one: "{{count}} e-book",
    ebooks_other: "{{count}} e-books",
    audiobooks_one: "{{count}} luisterboek",
    audiobooks_other: "{{count}} luisterboeken",
    title: "{{files}} verplaatsen?",
    titleBoth: "{{ebooks}} en {{audiobooks}} verplaatsen?",
    synced:
      "Mappen die je synchroniseert, bijvoorbeeld met een e-reader, worden opnieuw gesynchroniseerd.",
    now: "Nu",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Daarna",
    confirm: "Opslaan en verplaatsen",
  },
  moving: "Verplaatsen: {{done}} van {{total}}",
  saved: "Opgeslagen",
  notMoved_one:
    "{{count}} bestand kon niet worden verplaatst. Het logboek van de server vermeldt waarom.",
  notMoved_other:
    "{{count}} bestanden konden niet worden verplaatst. Het logboek van de server vermeldt waarom.",
  checking: "Bestanden controleren…",
  errors: {
    filesMoving:
      "Er is niets opgeslagen, omdat er bestanden werden verplaatst. Sla opnieuw op als dat klaar is.",
    invalidPattern:
      "De server accepteert deze patronen niet. Laad de pagina opnieuw.",
  },
  problems: {
    empty: "Vul een patroon in of kies een indeling.",
    tooLong: "Een patroon heeft maximaal 200 tekens.",
    brace: "Bij een accolade ontbreekt de partner.",
    severalWords: "In een paar accolades past maar één woord: {{part}}",
    unknownWord: "Het woord {{part}} bestaat niet.",
    use: "{{word}} gebruiken",
    slashInBraces: "Zet de / buiten de accolades: {{part}}",
    noTitle: "Voeg {title} toe, zodat elk boek een eigen naam heeft.",
    noFolder: "Voeg een / na {title} toe, zodat de bestanden een map delen.",
    noTrack: "Voeg {track} toe, zodat elk bestand een eigen naam heeft.",
    trackBeforeFolder: "Zet {{part}} na de map met {title}.",
  },
} satisfies Translation<"file-patterns">;
