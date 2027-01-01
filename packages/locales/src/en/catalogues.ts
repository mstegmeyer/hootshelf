const catalogues = {
  title: "Book catalogues",
  demoNotice: "Catalogue settings cannot be changed in the demo.",
  test: "Test them all",
  testing: "Testing…",
  testedIsbn:
    "Tested with ISBN {{isbn}}, the BnF and the BNE with a French and a Spanish one",
  orderTitle: "Order",
  orderIntro: "Asked in this order; later ones fill gaps.",
  moveUp: "Move {{name}} up",
  moveDown: "Move {{name}} down",
  toggleCatalogue: "Use {{name}}",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    bnf: "Bibliothèque nationale de France (BnF)",
    bne: "Biblioteca Nacional de España (BNE)",
    dnb_covers: "DNB covers",
  },
  descriptions: {
    openlibrary: "International book catalogue and covers",
    googlebooks: "Broad coverage of English and international books",
    dnb: "Catalogue of the German National Library",
    bnf: "Catalogue of the French National Library, asked only for French ISBNs",
    bne: "Catalogue of the Spanish National Library, asked only for Spanish ISBNs",
  },
  needsKey: "Needs a key",
  googleKeyLink: "How to get a Google Books API key",
  nationalFirstLabel: "National catalogue first",
  nationalFirstHint:
    "Asks the DNB first for German ISBNs (978-3), the BnF for French ones (978-2, 979-10) and the BNE for Spanish ones (978-84, 979-13).",
  keyTitle: "Google Books API key",
  keyIntro:
    "Google requires an API key for every request. The key is never sent back to browsers once saved.",
  keyFromEnv:
    "Set in the environment (GOOGLE_BOOKS_API_KEY, ending in …{{lastFour}}).",
  keyFromEnvShort: "Set in the environment (GOOGLE_BOOKS_API_KEY).",
  keyFromDb: "Saved in the database (ending in …{{lastFour}}).",
  keyFromDbShort: "Saved in the database.",
  keyNone: "No API key is set.",
  keyLabel: "API key",
  keyPlaceholder: "AIza…",
  keySave: "Save key",
  keyReplace: "Replace key",
  keyRemove: "Remove key",
  keySaved: "Google Books API key saved.",
  keyRemoved: "Google Books API key removed.",
  keyBackupNote:
    "A key saved here is stored in library.db and included in database backups.",
  dnbCoversTitle: "DNB covers",
  dnbCoversToggle: "Use DNB covers",
  dnbCoversFromEnv: "Set in the environment (DNB_COVERS_URL).",
  dnbCoversLicence:
    "The DNB shows these covers through the VLB cover service under an agreement for libraries and refers anyone who wants to re-use them to the VLB. Whether your use is covered is for you to decide.",
  dnbCoversLicenceLink: "DNB catalogue image notice",
  testOne: "Test {{name}}",
  notAsked: "Not asked yet",
  moved: "{{name}} is now {{position}} of {{total}}",
  testResult: {
    ok: "{{ms}} ms",
    disabled: "Off",
    no_key: "Needs a key",
    rate_limited: "Quota used up (HTTP 429)",
    timeout: "Does not answer",
    errorHttp: "Failed (HTTP {{status}})",
    error: "Does not answer",
  },
};

export default catalogues;

declare module "../types.ts" {
  interface Namespaces {
    catalogues: typeof catalogues;
  }
}
