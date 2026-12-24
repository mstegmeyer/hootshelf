import type { Translation } from "../types.ts";

export default {
  title: "Boekencatalogi",
  subtitle:
    "Welke boekencatalogi worden geraadpleegd, in welke volgorde en of ze bereikbaar zijn",
  demoNotice:
    "In de demo kun je de instellingen van de catalogi niet wijzigen.",
  test: "Catalogi testen",
  testing: "Testen…",
  testedIsbn:
    "Getest met ISBN {{isbn}}, de BnF en de BNE met een Frans en een Spaans ISBN",
  orderTitle: "Volgorde",
  orderIntro:
    "Sleep om de volgorde te wijzigen. Bij het opzoeken worden de ingeschakelde catalogi in deze volgorde geraadpleegd. Wat er ontbreekt, wordt aangevuld uit de volgende.",
  moveUp: "{{name}} omhoog",
  moveDown: "{{name}} omlaag",
  toggleCatalogue: "{{name}} gebruiken",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    bnf: "Bibliothèque nationale de France (BnF)",
    bne: "Biblioteca Nacional de España (BNE)",
    dnb_covers: "DNB-omslagen",
  },
  descriptions: {
    openlibrary: "Internationale boekencatalogus en omslagen",
    googlebooks: "Groot aanbod van Engelstalige en internationale boeken",
    dnb: "Catalogus van de Duitse nationale bibliotheek",
    bnf: "Catalogus van de Franse nationale bibliotheek, alleen geraadpleegd voor Franse ISBN’s",
    bne: "Catalogus van de Spaanse nationale bibliotheek, alleen geraadpleegd voor Spaanse ISBN’s",
  },
  status: {
    on: "Aan",
    off: "Uit",
    needs_key: "Sleutel nodig",
  },
  googleNeedsKeyNote:
    "Google Books wordt overgeslagen zolang er geen API-sleutel is ingesteld.",
  googleKeyLink: "Zo krijg je een API-sleutel voor Google Books",
  nationalFirstLabel: "Nationale catalogus eerst",
  nationalFirstHint:
    "Raadpleegt eerst de DNB bij Duitse ISBN’s (978-3), de BnF bij Franse (978-2, 979-10) en de BNE bij Spaanse (978-84, 979-13).",
  keyTitle: "API-sleutel voor Google Books",
  keyIntro:
    "Google vereist een API-sleutel voor elke aanvraag. Een opgeslagen sleutel wordt nooit meer naar browsers gestuurd.",
  keyFromEnv:
    "Ingesteld via een omgevingsvariabele (GOOGLE_BOOKS_API_KEY, eindigt op …{{lastFour}}).",
  keyFromEnvShort:
    "Ingesteld via een omgevingsvariabele (GOOGLE_BOOKS_API_KEY).",
  keyFromDb: "Opgeslagen in de database (eindigt op …{{lastFour}}).",
  keyFromDbShort: "Opgeslagen in de database.",
  keyNone: "Er is geen API-sleutel ingesteld.",
  keyLabel: "API-sleutel",
  keyPlaceholder: "AIza…",
  keySave: "Sleutel opslaan",
  keyReplace: "Sleutel vervangen",
  keyRemove: "Sleutel verwijderen",
  keySaved: "API-sleutel voor Google Books opgeslagen.",
  keyRemoved: "API-sleutel voor Google Books verwijderd.",
  keyBackupNote:
    "Een sleutel die je hier opslaat, staat in library.db en zit ook in back-ups van de database.",
  dnbCoversTitle: "DNB-omslagen",
  dnbCoversToggle: "DNB-omslagen gebruiken",
  dnbCoversFromEnv: "Ingesteld via een omgevingsvariabele (DNB_COVERS_URL).",
  dnbCoversLicence:
    "De DNB toont deze omslagen via de omslagdienst van het VLB op basis van een overeenkomst voor bibliotheken. Wie ze wil hergebruiken, wordt naar het VLB verwezen. Of jouw gebruik daaronder valt, bepaal je zelf.",
  dnbCoversLicenceLink: "Toelichting van de DNB bij catalogusafbeeldingen",
  testResult: {
    ok: "OK · {{ms}} ms",
    disabled: "Uit",
    no_key: "Geen API-sleutel",
    rate_limited: "Limiet bereikt (HTTP 429)",
    timeout: "Time-out",
    errorHttp: "Mislukt (HTTP {{status}})",
    error: "Niet bereikbaar",
  },
} satisfies Translation<"catalogues">;
