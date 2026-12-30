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
  actionLabel: "Wat moet er met {{title}} gebeuren",
  actions: {
    new: "Nieuw boek",
    attach: "Toevoegen aan “{{title}}”",
    skip: "Overslaan",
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
    pending_one:
      "{{count}} nieuw boek heeft nog geen gegevens uit de catalogi.",
    pending_other:
      "{{count}} nieuwe boeken hebben nog geen gegevens uit de catalogi.",
    start: "Gegevens ophalen",
    running:
      "Gegevens worden uit de catalogi opgehaald ({{done}} van {{total}})…",
    stop: "Stoppen met ophalen",
  },
  problems: {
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
  nothingChosen: "Niets gekozen om te importeren",
  progress: "{{done}} van {{count}} geïmporteerd",
  stop: "Stoppen",
  stopped: "Gestopt. Wat niet is geïmporteerd, staat nog in de importmap.",
  done_one: "{{count}} boek geïmporteerd.",
  done_other: "{{count}} boeken geïmporteerd.",
  failed_one:
    "{{count}} kon niet worden geïmporteerd en blijft in de importmap:",
  failed_other:
    "{{count}} konden niet worden geïmporteerd en blijven in de importmap:",
  toLibrary: "Naar de bibliotheek",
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
    pending_one:
      "Bij {{count}} nieuw boek ontbreken details die de catalogi misschien kennen.",
    pending_other:
      "Bij {{count}} nieuwe boeken ontbreken details die de catalogi misschien kennen.",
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
    filters: {
      all: "Alle ({{count}})",
      matched: "Gekoppeld ({{count}})",
      lookedUp: "Opgezocht ({{count}})",
      notFound: "Niet gevonden ({{count}})",
      alreadyImported: "Al geïmporteerd ({{count}})",
    },
    lookup: {
      pending_one: "{{count}} boek nog niet opgezocht in de catalogi.",
      pending_other: "{{count}} boeken nog niet opgezocht in de catalogi.",
      running:
        "Gegevens worden opgezocht in de catalogi ({{done}} van {{total}})…",
      start: "Opzoeken in catalogi",
      resume: "Verder zoeken",
      stop: "Stoppen met zoeken",
      unavailable:
        "De catalogi waren niet bereikbaar. Je kunt later verdergaan of importeren met de gegevens uit het csv-bestand.",
    },
    badges: {
      matchedIsbn: "In de bibliotheek (ISBN)",
      matchedTitle: "In de bibliotheek (titel en auteur)",
      lookedUp: "Gevonden in catalogi",
      notFound: "Niet gevonden in catalogi",
      pending: "Nog niet opgezocht",
      alreadyImported: "Al in je leesgeschiedenis",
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
      repeated_one:
        "{{count}} boek komt meer dan één keer in het bestand voor.",
      repeated_other:
        "{{count}} boeken komen meer dan één keer in het bestand voor.",
      unreadable_one:
        "Bij {{count}} item kon een datum, aantal pagina’s of beoordeling niet worden gelezen.",
      unreadable_other:
        "Bij {{count}} items kon een datum, aantal pagina’s of beoordeling niet worden gelezen.",
    },
    hints: {
      repeated: "Zelfde boek als op regel {{line}} van het bestand",
      dates: "Datum niet leesbaar",
      pages: "Aantal pagina’s niet leesbaar",
      rating: "Beoordeling niet leesbaar",
    },
    columns: {
      book: "Boek",
      match: "Koppeling",
      action: "Actie",
    },
    actions: {
      match: "Koppelen aan “{{title}}”",
      create: "Boek toevoegen (niet in bezit)",
      skip: "Overslaan",
    },
    actionLabel: "Wat moet er met {{title}} gebeuren",
    start_one: "{{count}} item importeren",
    start_other: "{{count}} items importeren",
    nothingChosen: "Niets gekozen om te importeren",
    importing: "Leesgeschiedenis wordt geïmporteerd…",
    discard: "Opnieuw beginnen",
    doneSummary:
      "{{readings}} items geïmporteerd ({{books}} nieuwe boeken toegevoegd, {{skipped}} overgeslagen).",
    toReading: "Naar Lezen",
    toStatistics: "Naar Statistieken",
  },
} satisfies Translation<"imports">;
