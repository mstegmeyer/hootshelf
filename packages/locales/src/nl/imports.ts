import type { Translation } from "../types.ts";

export default {
  title: "E-books importeren",
  subtitle:
    "Epub- en pdf-bestanden die naar de importmap op de server zijn gekopieerd, ook een Calibre-bibliotheek",
  empty:
    "Er staan geen e-books in de importmap. Kopieer epub- of pdf-bestanden of een Calibre-bibliotheek naar _import in de e-bookmap en controleer het opnieuw.",
  inAudiobookFolder:
    "Sommige van deze e-books staan in _import in de luisterboekenmap. Vanaf versie 2 wordt daar niet meer gezocht: kopieer e-books voortaan naar _import in de e-bookmap.",
  checkAgain: "Opnieuw controleren",
  reading: "De importmap wordt gelezen…",
  actions: {
    attach: "Toevoegen aan “{{title}}”",
  },
  series: "Deel {{position}} van {{name}}",
  calibre: "Calibre",
  catalogues: "Catalogi",
  fetch: {
    action: "Gegevens van {{title}} uit de catalogi ophalen",
    revert: "Terug naar de gegevens uit {{source}}",
    files: "het bestand",
    notFound: "Geen catalogus kent dit boek.",
    unavailable: "De catalogi zijn niet bereikbaar. Probeer het later opnieuw.",
    byIsbn: "Gevonden op ISBN.",
    otherBook: "Het ISBN van het bestand hoort bij “{{title}}”.",
    byTitle: "Gevonden op titel en auteur.",
    chooseAnother: "Kies een ander",
    unsure: "De catalogi weten niet zeker welk boek dit is.",
    choose: "Kies het boek",
    which: "Welk boek is het?",
  },
  problems: {
    edition_unanswered:
      "De catalogi hebben niet geantwoord voor de gekozen editie",
    duplicate_file: "Al in de bibliotheek",
    format_exists: "Het bijbehorende boek heeft al een bestand in dit formaat",
    unsupported_file: "Geen epub of pdf",
    unreadable_file: "Het bestand kon niet worden gelezen",
    file_too_large: "Te groot",
    isbn_taken: "Een ander boek heeft dit ISBN",
    not_found: "Niet meer in de importmap",
    other: "Kon niet worden toegevoegd",
  },
  openBook: "Boek openen",
  start_one: "{{count}} boek importeren",
  start_other: "{{count}} boeken importeren",
  progress: "{{done}} van {{count}} geïmporteerd",
  stop: "Stoppen",
  stopped: "Gestopt. Wat niet is geïmporteerd, staat nog in de importmap.",
  groups: {
    ready_one: "{{formatted}} klaar.",
    ready_other: "{{formatted}} klaar.",
    decision_one: "{{formatted}} heeft een keuze nodig.",
    decision_other: "{{formatted}} hebben een keuze nodig.",
    problem_one: "{{formatted}} kan niet worden gelezen.",
    problem_other: "{{formatted}} kunnen niet worden gelezen.",
    here_one: "{{formatted}} staat al in de bibliotheek.",
    here_other: "{{formatted}} staan al in de bibliotheek.",
  },
  nothingToDo: "Niets te doen.",
  yourTurn: "Jij bent aan zet.",
  showList: "Lijst tonen",
  hideList: "Lijst verbergen",
  leaveOut: "Weglaten",
  putBack: "Weer meenemen",
  leftOut: "Weggelaten",
  itsNew: "Het is een nieuw boek",
  addTo: "Toevoegen aan het boek in {{place}}",
  addToIt: "Toevoegen aan je boek",
  lookFor: "Zelf zoeken",
  oneMore: "Er is er nog een klaar",
  couldBe: "{{title}} kan een van deze zijn:",
  hereAlready: "{{title}}: het boek heeft al een bestand van dit formaat.",
  replaceFile: "Vervang het bestand op de pagina van {{title}}",
  lookAtThem: "Bekijken",
  backToRest: "Terug naar de rest",
  importMore_one: "Nog {{count}} importeren",
  importMore_other: "Nog {{count}} importeren",
  arrived_one: "{{formatted}} nieuw boek in je bibliotheek",
  arrived_other: "{{formatted}} nieuwe boeken in je bibliotheek",
  failed_one:
    "{{count}} kon niet worden geïmporteerd en blijft in de importmap.",
  failed_other:
    "{{count}} konden niet worden geïmporteerd en blijven in de importmap.",
  audiobooks: {
    title: "Luisterboeken importeren",
    subtitle:
      "Luisterboeken die naar de importmap op de server zijn gekopieerd.",
    guide: "Kom je van Audible?",
    empty:
      "Er staan geen luisterboeken in de importmap. Kopieer ze naar _import in de luisterboekenmap, wacht tot het kopiëren klaar is en controleer het opnieuw.",
    missing: "Ontbreekt: {{gaps}}.",
    gaps: {
      authors: "auteur",
      description: "beschrijving",
      genre: "genre",
      publishedYear: "jaar",
      cover: "omslag",
    },
    problems: {
      unreadable_file:
        "Een bestand kon niet worden gelezen. Wordt het nog gekopieerd?",
      format_exists: "Het bijbehorende boek heeft al een luisterboek",
      mixed_folder:
        "Bestanden van meerdere luisterboeken. Zet ze in een map per boek.",
      crowded_folder:
        "In deze map staan ook andere boeken. Verplaats ze eerst.",
      changed:
        "De bestanden zijn intussen gewijzigd. Wacht tot het kopiëren klaar is en controleer het opnieuw.",
    },
  },
  readingHistory: {
    title: "Leesgeschiedenis importeren",
    subtitle: "Uit Goodreads of StoryGraph",
    uploadTitle: "Csv-export kiezen",
    uploadHint:
      "Upload een csv-bestand dat je uit Goodreads of StoryGraph hebt geëxporteerd. Er wordt pas iets toegevoegd als je het voorbeeld hebt bekeken en bevestigd.",
    chooseFile: "Csv-bestand kiezen",
    parsing: "Csv wordt gelezen en met je bibliotheek vergeleken…",
    unsupportedFormat:
      "Dit bestand wordt niet herkend als csv-export van Goodreads of StoryGraph.",
    emptyCsv: "Dit csv-bestand bevat geen boeken om te importeren.",
    source: {
      goodreads: "Goodreads-export",
      storygraph: "StoryGraph-export",
    },
    lookup: {
      looking: "Zoeken…",
      running:
        "Gegevens worden opgezocht in de catalogi ({{done}} van {{total}})…",
      unavailable:
        "De catalogi waren niet bereikbaar. Je kunt later verdergaan of importeren met de gegevens uit het csv-bestand.",
    },
    statuses: {
      read: "Gelezen",
      reading: "Aan het lezen",
      want: "Wil ik lezen",
      abandoned: "Gestopt",
    },
    notices: {
      skipped_one:
        "{{count}} regel in het bestand heeft geen titel en is weggelaten.",
      skipped_other:
        "{{count}} regels in het bestand hebben geen titel en zijn weggelaten.",
    },
    hints: {
      dates: "Datum niet leesbaar",
      pages: "Aantal pagina’s niet leesbaar",
      rating: "Beoordeling niet leesbaar",
    },
    inLibrary: "In je bibliotheek",
    found: "Gevonden in catalogi",
    line: "Regel {{line}}",
    twice: "“{{title}}” staat {{times}} keer in het bestand.",
    both: "Beide",
    all: "Alle {{times}}",
    unknownBook: "Geen catalogus kent “{{title}}”.",
    addWithout: "Toevoegen zonder gegevens",
    addAll: "Alle {{formatted}} zonder gegevens toevoegen",
    moreReady_one: "Nog {{formatted}} is klaar",
    moreReady_other: "Nog {{formatted}} zijn klaar",
    start_one: "{{count}} item importeren",
    start_other: "{{count}} items importeren",
    imported_one: "{{formatted}} item geïmporteerd",
    imported_other: "{{formatted}} items geïmporteerd",
    already_one: "{{formatted}} stond al in je leesgeschiedenis.",
    already_other: "{{formatted}} stonden al in je leesgeschiedenis.",
    here_one: "{{formatted}} staat al in je leesgeschiedenis.",
    here_other: "{{formatted}} staan al in je leesgeschiedenis.",
    toJournal: "Dagboek openen",
    another: "Ander bestand kiezen",
    showMore: "Meer tonen",
    discard: "Opnieuw beginnen",
  },
} satisfies Translation<"imports">;
