import type { Translation } from "../types.ts";

export default {
  title: "Catalogues de livres",
  demoNotice:
    "Dans la démo, les réglages des catalogues ne peuvent pas être modifiés.",
  test: "Tout tester",
  testing: "Test en cours…",
  testedIsbn:
    "Test avec l’ISBN {{isbn}} ; pour la BnF et la BNE, avec un ISBN français et un espagnol",
  orderTitle: "Ordre",
  orderIntro: "Interrogés dans cet ordre ; les suivants comblent les manques.",
  moveUp: "Monter {{name}}",
  moveDown: "Descendre {{name}}",
  toggleCatalogue: "Utiliser {{name}}",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    bnf: "Bibliothèque nationale de France (BnF)",
    bne: "Biblioteca Nacional de España (BNE)",
    dnb_covers: "Couvertures DNB",
  },
  descriptions: {
    openlibrary: "Catalogue international de livres et couvertures",
    googlebooks:
      "Vaste catalogue de livres en anglais et dans d’autres langues",
    dnb: "Catalogue de la Bibliothèque nationale allemande",
    bnf: "Catalogue de la Bibliothèque nationale de France, interrogé uniquement pour les ISBN français",
    bne: "Catalogue de la Bibliothèque nationale d’Espagne, interrogé uniquement pour les ISBN espagnols",
  },
  needsKey: "Clé requise",
  googleKeyLink: "Comment obtenir une clé API Google Books",
  nationalFirstLabel: "Catalogue national en premier",
  nationalFirstHint:
    "Interroge d’abord la DNB pour les ISBN allemands (978-3), la BnF pour les français (978-2, 979-10) et la BNE pour les espagnols (978-84, 979-13).",
  keyTitle: "Clé API Google Books",
  keyIntro:
    "Google exige une clé API pour chaque requête. Une fois enregistrée, la clé n’est plus jamais renvoyée aux navigateurs.",
  keyFromEnv:
    "Définie dans l’environnement (GOOGLE_BOOKS_API_KEY, se terminant par …{{lastFour}}).",
  keyFromEnvShort: "Définie dans l’environnement (GOOGLE_BOOKS_API_KEY).",
  keyFromDb:
    "Enregistrée dans la base de données (se terminant par …{{lastFour}}).",
  keyFromDbShort: "Enregistrée dans la base de données.",
  keyNone: "Aucune clé API n’est définie.",
  keyLabel: "Clé API",
  keyPlaceholder: "AIza…",
  keySave: "Enregistrer la clé",
  keyReplace: "Remplacer la clé",
  keyRemove: "Supprimer la clé",
  keySaved: "Clé API Google Books enregistrée.",
  keyRemoved: "Clé API Google Books supprimée.",
  keyBackupNote:
    "Une clé enregistrée ici est stockée dans library.db et incluse dans les sauvegardes de la base de données.",
  dnbCoversTitle: "Couvertures DNB",
  dnbCoversToggle: "Utiliser les couvertures DNB",
  dnbCoversFromEnv: "Définies dans l’environnement (DNB_COVERS_URL).",
  dnbCoversLicence:
    "La DNB affiche ces couvertures grâce au service du VLB, dans le cadre d’un accord pour les bibliothèques, et renvoie vers le VLB quiconque souhaite les réutiliser. À vous de juger si votre usage est autorisé.",
  dnbCoversLicenceLink: "Avis de la DNB sur les images du catalogue",
  testOne: "Tester {{name}}",
  notAsked: "Pas encore interrogé",
  moved: "{{name}} est maintenant en position {{position}} sur {{total}}",
  testResult: {
    ok: "{{ms}} ms",
    disabled: "Inactif",
    no_key: "Clé requise",
    rate_limited: "Quota épuisé (HTTP 429)",
    timeout: "Ne répond pas",
    errorHttp: "Échec (HTTP {{status}})",
    error: "Ne répond pas",
  },
} satisfies Translation<"catalogues">;
