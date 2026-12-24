import type { Translation } from "../types.ts";

export default {
  title: "Cataloghi di libri",
  subtitle:
    "Quali cataloghi di libri vengono consultati, in che ordine e se sono raggiungibili",
  demoNotice:
    "Nella demo non è possibile modificare le impostazioni dei cataloghi.",
  test: "Verifica cataloghi",
  testing: "Verifica…",
  testedIsbn:
    "Verificati con l’ISBN {{isbn}}, la BnF e la BNE con uno francese e uno spagnolo",
  orderTitle: "Ordine",
  orderIntro:
    "Trascina per cambiare l’ordine. Le ricerche consultano i cataloghi attivi in quest’ordine e completano i dati mancanti con quelli successivi.",
  moveUp: "Sposta {{name}} verso l’alto",
  moveDown: "Sposta {{name}} verso il basso",
  toggleCatalogue: "Usa {{name}}",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    bnf: "Bibliothèque nationale de France (BnF)",
    bne: "Biblioteca Nacional de España (BNE)",
    dnb_covers: "Copertine DNB",
  },
  descriptions: {
    openlibrary: "Catalogo internazionale di libri e copertine",
    googlebooks: "Ampia scelta di libri in inglese e internazionali",
    dnb: "Catalogo della Biblioteca nazionale tedesca",
    bnf: "Catalogo della Biblioteca nazionale francese, consultato solo per gli ISBN francesi",
    bne: "Catalogo della Biblioteca nazionale spagnola, consultato solo per gli ISBN spagnoli",
  },
  status: {
    on: "Attivo",
    off: "Non attivo",
    needs_key: "Serve una chiave",
  },
  googleNeedsKeyNote:
    "Google Books viene saltato finché non imposti una chiave API.",
  googleKeyLink: "Come ottenere una chiave API di Google Books",
  nationalFirstLabel: "Prima il catalogo nazionale",
  nationalFirstHint:
    "Consulta per prima la DNB per gli ISBN tedeschi (978-3), la BnF per quelli francesi (978-2, 979-10) e la BNE per quelli spagnoli (978-84, 979-13).",
  keyTitle: "Chiave API di Google Books",
  keyIntro:
    "Google richiede una chiave API per ogni richiesta. Una volta salvata, la chiave non viene più inviata ai browser.",
  keyFromEnv:
    "Impostata nelle variabili d’ambiente (GOOGLE_BOOKS_API_KEY, termina con …{{lastFour}}).",
  keyFromEnvShort:
    "Impostata nelle variabili d’ambiente (GOOGLE_BOOKS_API_KEY).",
  keyFromDb: "Salvata nel database (termina con …{{lastFour}}).",
  keyFromDbShort: "Salvata nel database.",
  keyNone: "Nessuna chiave API impostata.",
  keyLabel: "Chiave API",
  keyPlaceholder: "AIza…",
  keySave: "Salva chiave",
  keyReplace: "Sostituisci chiave",
  keyRemove: "Rimuovi chiave",
  keySaved: "Chiave API di Google Books salvata.",
  keyRemoved: "Chiave API di Google Books rimossa.",
  keyBackupNote:
    "Una chiave salvata qui si trova in library.db ed è inclusa nei backup del database.",
  dnbCoversTitle: "Copertine DNB",
  dnbCoversToggle: "Usa le copertine DNB",
  dnbCoversFromEnv: "Impostate nelle variabili d’ambiente (DNB_COVERS_URL).",
  dnbCoversLicence:
    "La DNB mostra queste copertine tramite il servizio del VLB, in base a un accordo per le biblioteche, e rimanda al VLB chi vuole riutilizzarle. Sta a te valutare se il tuo uso è consentito.",
  dnbCoversLicenceLink: "Nota della DNB sulle immagini del catalogo",
  testResult: {
    ok: "OK · {{ms}} ms",
    disabled: "Non attivo",
    no_key: "Nessuna chiave API",
    rate_limited: "Quota esaurita (HTTP 429)",
    timeout: "Tempo scaduto",
    errorHttp: "Errore (HTTP {{status}})",
    error: "Non raggiungibile",
  },
} satisfies Translation<"catalogues">;
