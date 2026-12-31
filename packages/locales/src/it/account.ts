import type { Translation } from "../types.ts";

export default {
  title: "Account",
  nameTitle: "Nome",
  nameSaved: "Il tuo nome è stato modificato.",
  languageTitle: "Lingua",
  languageIntro:
    "Vale in tutti i browser in cui accedi. L’app mobile usa la lingua del telefono.",
  languageDemo: "Nella demo vale solo in questo browser, finché non esci.",
  passwordTitle: "Password",
  passwordIntro:
    "Se cambi la password, la sessione viene chiusa sugli altri tuoi dispositivi.",
  revokeKeys: "Revoca anche le password per le app e le chiavi API",
  revokeKeysHint:
    "Altrimenti i tuoi e-reader, script e assistenti mantengono l’accesso.",
  currentPassword: "Password attuale",
  newPassword: "Nuova password",
  wrongPassword: "La password attuale non è corretta.",
  passwordSaved: "La tua password è stata modificata.",
  phoneTitle: "App mobile",
  phoneIntro:
    "Con l’app Hootshelf per iPhone e Android puoi scansionare codici a barre, leggere e-book e ascoltare audiolibri, anche offline.",
  phoneAddress: "Nell’app, inserisci questo indirizzo:",
  phoneCopy: "Copia",
  phoneCopied: "Indirizzo copiato",
  phoneCopyFailed:
    "Impossibile copiare l’indirizzo. È già selezionato: copialo a mano.",
  phoneLocalOnly:
    "Questo indirizzo funziona solo su questo computer. Sul telefono usa l’indirizzo con cui gli altri dispositivi raggiungono questo server, per esempio http://192.168.1.20:3000.",
  phoneSignIn: "…e accedi con {{email}} e la tua password.",
  phoneQr: "Codice QR per connettere l’app mobile",
  phoneQrHint:
    "Oppure scansiona questo codice dalla schermata di connessione dell’app. Contiene l’indirizzo e la tua e-mail, non la password.",
  appStore: "App Store",
  playStore: "Google Play",
  readingImportTitle: "Importa cronologia di lettura",
  readingImportIntro:
    "Importa libri, date, valutazioni e note da un’esportazione CSV di Goodreads o StoryGraph. Le voci di lettura vengono aggiunte solo al tuo account.",
  readingImportAction: "Importa cronologia di lettura",
  opdsTitle: "E-reader",
  ereadersIntro:
    "Sull’e-reader usa una password per le app, mai quella del tuo account.",
  ereadersHelp: "Aiuto",
  appPasswordsHeading: "Password per le app",
  opdsHeading: "Scarica libri (OPDS)",
  opdsAddress: "Indirizzo del catalogo OPDS",
  opdsCopied: "Indirizzo del catalogo copiato",
  syncHeading: "Sincronizza con KOReader",
  syncIntro: "Riprendi da dove eri, in KOReader e in Hootshelf.",
  addressLabel: "Indirizzo",
  syncAddress: "Indirizzo di sincronizzazione per KOReader",
  syncAddressCopied: "Indirizzo copiato",
  syncSetup: "Configura KOReader",
  syncNeedsFirst: "Prima crea una password per le app.",
  syncNeedsNew:
    "Prima crea una nuova password per le app. Quelle più vecchie non permettono di sincronizzare.",
  syncMenuEntry: "Sincronizzare la posizione…",
  syncStep1:
    "Apri un libro scaricato da Hootshelf, poi <b>Sincronizzare la posizione di lettura</b> nella scheda degli strumenti.",
  syncStep2:
    "<b>Server sincronizzazione personalizzato</b>: inserisci l’indirizzo di sincronizzazione.",
  syncStep3:
    "<b>Registrati / Accedi</b>: {{email}}, password per le app, poi <b>Accedi</b>, non Registrati.",
  syncStep4:
    "Attiva <b>Mantieni automaticamente sincronizzati i documenti</b>, poi <b>Trasferisci ora i progressi da questo dispositivo</b>.",
  syncDone:
    "Il libro compare poi in “Lettura”. Quando lo apri risulta iniziato, all’ultima pagina finito.",
  appPasswordName: "Nome del dispositivo o dell’app",
  appPasswordPlaceholder: "ad es. KOReader",
  appPasswordCreate: "Crea",
  appPasswordCreatedTitle: "Nuova password per le app",
  appPasswordShownOnce:
    "Viene mostrata una volta sola. Gli spazi sono facoltativi.",
  appPasswordCopy: "Copia password",
  appPasswordCopied: "Password per le app copiata",
  appPasswordCopyFailed:
    "Impossibile copiare la password. È già selezionata: copiala a mano.",
  appPasswordEmpty: "Ancora nessuna password per le app.",
  appPasswordCreatedAt: "Creata: {{date}}",
  appPasswordLastUsed: "Ultimo uso: {{date}}",
  appPasswordNeverUsed: "Mai usata",
  appPasswordDownloadOnly: "Solo per scaricare, non sincronizza",
  appPasswordUnknownBook: "{{date}}: inviato un libro sconosciuto",
  appPasswordRevoke: "Revoca",
  revokeTitle: "Revocare “{{name}}”?",
  revokeText: "Smetterà subito di funzionare.",
  appPasswordRevoked: "Password per le app revocata",
  assistantsTitle: "Assistenti e script",
  assistantsIntro:
    "Lascia che un assistente IA o uno script usi la tua biblioteca. Agisce a tuo nome.",
  apiKeysHeading: "Chiavi API",
  apiKeyName: "Nome",
  apiKeyPlaceholder: "ad es. Claude",
  apiKeyAccess: "Accesso",
  apiKeyWrite: "Lettura e scrittura",
  apiKeyRead: "Sola lettura",
  apiKeyCreatedTitle: "Nuova chiave API: {{name}}",
  apiKeyShownOnce: "Viene mostrata una volta sola.",
  apiKeyCopy: "Copia chiave",
  apiKeyCopied: "Chiave API copiata",
  apiKeyCopyFailed:
    "Impossibile copiare la chiave. È già selezionata: copiala a mano.",
  apiKeyEmpty: "Ancora nessuna chiave API.",
  apiKeyRevoked: "Chiave API revocata",
  assistantsHelp: "Aiuto",
  connectHeading: "Collega un assistente",
  mcpAddress: "Indirizzo MCP",
  mcpCopied: "Indirizzo MCP copiato",
  claudeCodeCommand: "Comando per Claude Code",
  claudeCodeCopied: "Comando copiato",
  claudeCodeCopyFailed:
    "Impossibile copiare il comando. È già selezionato: copialo a mano.",
  claudeCodeKey: "la tua chiave",
  mcpPublicHint:
    "Le app di chat raggiungono questo indirizzo solo se è pubblico e usa HTTPS.",
  mcpPrivacyHint:
    "Ciò che un assistente legge arriva all’azienda che lo gestisce.",
} satisfies Translation<"account">;
