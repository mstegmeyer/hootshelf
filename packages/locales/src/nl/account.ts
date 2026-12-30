import type { Translation } from "../types.ts";

export default {
  title: "Account",
  nameTitle: "Naam",
  nameSaved: "Je naam is gewijzigd.",
  languageTitle: "Taal",
  languageIntro:
    "Deze geldt in elke browser waarin je inlogt. De mobiele app gebruikt de taal van de telefoon.",
  languageDemo: "In de demo geldt deze alleen in deze browser, tot je uitlogt.",
  passwordTitle: "Wachtwoord",
  passwordIntro:
    "Als je je wachtwoord wijzigt, word je op je andere apparaten uitgelogd.",
  revokeKeys: "Ook app-wachtwoorden en API-sleutels intrekken",
  revokeKeysHint: "Anders houden je e-readers, scripts en assistenten toegang.",
  currentPassword: "Huidig wachtwoord",
  newPassword: "Nieuw wachtwoord",
  wrongPassword: "Het huidige wachtwoord is onjuist.",
  passwordSaved: "Je wachtwoord is gewijzigd.",
  phoneTitle: "Mobiele app",
  phoneIntro:
    "Met de Hootshelf-app voor iPhone en Android scan je barcodes, lees je e-books en luister je naar luisterboeken, ook offline.",
  phoneAddress: "Vul dit adres in de app in:",
  phoneCopy: "Kopiëren",
  phoneCopied: "Adres gekopieerd",
  phoneCopyFailed:
    "Het adres kon niet worden gekopieerd. Het is geselecteerd, dus je kunt het zelf kopiëren.",
  phoneLocalOnly:
    "Dit adres werkt alleen op deze computer. Gebruik op je telefoon het adres waarop andere apparaten deze server bereiken, bijvoorbeeld http://192.168.1.20:3000.",
  phoneSignIn: "…en log in met {{email}} en je wachtwoord.",
  phoneQr: "QR-code om de mobiele app te verbinden",
  phoneQrHint:
    "Of scan deze code in het verbindingsscherm van de app. De code bevat het adres en je e-mailadres, niet je wachtwoord.",
  appStore: "App Store",
  playStore: "Google Play",
  readingImportTitle: "Leesgeschiedenis importeren",
  readingImportIntro:
    "Neem boeken, datums, beoordelingen en notities over uit een csv-export van Goodreads of StoryGraph. De leesgeschiedenis wordt alleen aan jouw account toegevoegd.",
  readingImportAction: "Leesgeschiedenis importeren",
  opdsTitle: "E-readers",
  ereadersIntro:
    "Gebruik op je e-reader een app-wachtwoord, nooit je echte wachtwoord.",
  ereadersHelp: "Hulp",
  appPasswordsHeading: "App-wachtwoorden",
  opdsHeading: "Boeken downloaden (OPDS)",
  opdsAddress: "Adres van de OPDS-catalogus",
  opdsCopied: "Catalogusadres gekopieerd",
  syncHeading: "Synchroniseren met KOReader",
  syncIntro: "Ga in KOReader en Hootshelf verder waar je gebleven was.",
  addressLabel: "Adres",
  syncAddress: "Sync-adres voor KOReader",
  syncAddressCopied: "Sync-adres gekopieerd",
  syncSetup: "KOReader instellen",
  syncNeedsFirst: "Maak eerst een app-wachtwoord aan.",
  syncNeedsNew:
    "Maak eerst een nieuw app-wachtwoord aan. Met oudere kun je niet synchroniseren.",
  syncMenuEntry: "Voortgangssynchronisatie",
  syncStep1:
    "Open een boek dat je uit Hootshelf hebt gedownload en kies <b>Voortgangssynchronisatie</b> op het tabblad met het gereedschapsicoon.",
  syncStep2: "<b>Aangepaste sync-server</b>: vul het sync-adres in.",
  syncStep3:
    "<b>Registreren / Log in</b>: {{email}}, app-wachtwoord en dan <b>Log in</b>, niet Registreren.",
  syncStep4:
    "Zet <b>Documenten automatisch gesynchroniseerd houden</b> aan en kies dan <b>Voortgang van dit apparaat pushen</b>.",
  syncDone:
    "Het boek staat daarna bij Lezen. Open je een boek, dan telt het als begonnen; op de laatste pagina telt het als uitgelezen.",
  appPasswordName: "Naam van apparaat of app",
  appPasswordPlaceholder: "bijv. KOReader",
  appPasswordCreate: "Aanmaken",
  appPasswordCreatedTitle: "Nieuw app-wachtwoord",
  appPasswordShownOnce: "Wordt maar één keer getoond. Spaties mag je weglaten.",
  appPasswordCopy: "Wachtwoord kopiëren",
  appPasswordCopied: "App-wachtwoord gekopieerd",
  appPasswordCopyFailed:
    "Het wachtwoord kon niet worden gekopieerd. Het is geselecteerd, dus je kunt het zelf kopiëren.",
  appPasswordEmpty: "Nog geen app-wachtwoorden.",
  appPasswordCreatedAt: "Aangemaakt op {{date}}",
  appPasswordLastUsed: "Laatst gebruikt op {{date}}",
  appPasswordNeverUsed: "Nooit gebruikt",
  appPasswordDownloadOnly: "Alleen downloaden, niet synchroniseren",
  appPasswordUnknownBook: "{{date}}: onbekend boek verzonden",
  appPasswordRevoke: "Intrekken",
  appPasswordRevoked: "App-wachtwoord ingetrokken",
  assistantsTitle: "Assistenten en scripts",
  assistantsIntro:
    "Laat een AI-assistent of een script je bibliotheek gebruiken. Die handelt namens jou.",
  apiKeysHeading: "API-sleutels",
  apiKeyName: "Naam",
  apiKeyPlaceholder: "bijv. Claude",
  apiKeyAccess: "Toegang",
  apiKeyWrite: "Lezen en schrijven",
  apiKeyRead: "Alleen lezen",
  apiKeyCreatedTitle: "Nieuwe API-sleutel: {{name}}",
  apiKeyShownOnce: "Wordt maar één keer getoond.",
  apiKeyCopy: "Sleutel kopiëren",
  apiKeyCopied: "API-sleutel gekopieerd",
  apiKeyCopyFailed:
    "Kopiëren is mislukt. De sleutel is geselecteerd, dus je kunt hem zelf kopiëren.",
  apiKeyEmpty: "Nog geen API-sleutels.",
  apiKeyRevoked: "API-sleutel ingetrokken",
  assistantsHelp: "Hulp",
  connectHeading: "Een assistent verbinden",
  mcpAddress: "MCP-adres",
  mcpCopied: "MCP-adres gekopieerd",
  claudeCodeCommand: "Opdracht voor Claude Code",
  claudeCodeCopied: "Opdracht gekopieerd",
  claudeCodeCopyFailed:
    "De opdracht kon niet worden gekopieerd. Hij is geselecteerd, dus je kunt hem zelf kopiëren.",
  claudeCodeKey: "je sleutel",
  mcpPublicHint:
    "Chat-apps bereiken dit adres alleen als het openbaar is en HTTPS gebruikt.",
  mcpPrivacyHint: "Wat een assistent leest, gaat naar het bedrijf erachter.",
} satisfies Translation<"account">;
