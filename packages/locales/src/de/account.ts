import type { Translation } from "../types.ts";

export default {
  title: "Konto",
  nameTitle: "Name",
  nameSaved: "Dein Name wurde geändert.",
  languageTitle: "Sprache",
  languageIntro:
    "Sie gilt in jedem Browser, in dem du dich anmeldest. Die Handy-App nutzt die Sprache des Handys.",
  languageDemo:
    "In der Demo gilt sie nur in diesem Browser, bis du dich abmeldest.",
  passwordTitle: "Passwort",
  passwordIntro:
    "Wenn du dein Passwort änderst, wirst du auf deinen anderen Geräten abgemeldet.",
  revokeKeys: "Auch App-Passwörter und API-Schlüssel widerrufen",
  revokeKeysHint:
    "Sonst behalten deine E-Reader, Skripte und Assistenten ihren Zugriff.",
  currentPassword: "Aktuelles Passwort",
  newPassword: "Neues Passwort",
  wrongPassword: "Das aktuelle Passwort ist falsch.",
  passwordSaved: "Dein Passwort wurde geändert.",
  phoneTitle: "Handy-App",
  phoneIntro:
    "Die Hootshelf-App für iPhone und Android scannt Barcodes, zeigt E-Books und spielt Hörbücher ab, auch offline.",
  phoneAddress: "Gib in der App diese Adresse ein:",
  phoneCopy: "Kopieren",
  phoneCopied: "Adresse kopiert",
  phoneCopyFailed:
    "Die Adresse konnte nicht kopiert werden. Sie ist markiert, kopiere sie selbst.",
  phoneLocalOnly:
    "Diese Adresse funktioniert nur auf diesem Computer. Nutze auf deinem Handy die Adresse, unter der andere Geräte diesen Server erreichen, zum Beispiel http://192.168.1.20:3000.",
  phoneSignIn: "…und melde dich mit {{email}} und deinem Passwort an.",
  phoneQr: "QR-Code zum Verbinden der Handy-App",
  phoneQrHint:
    "Oder scanne diesen Code auf dem Verbindungsbildschirm der App. Er enthält die Adresse und deine E-Mail-Adresse, aber kein Passwort.",
  appStore: "App Store",
  playStore: "Google Play",
  readingImportTitle: "Leseverlauf importieren",
  readingImportIntro:
    "Übernehme Bücher, Daten, Bewertungen und Notizen aus einem Goodreads- oder StoryGraph-CSV-Export. Importe legen nur Leseeinträge für dein Konto an.",
  readingImportAction: "Leseverlauf importieren",
  opdsTitle: "E-Reader",
  ereadersIntro: "Nutze auf dem E-Reader ein App-Passwort, nie dein echtes.",
  ereadersHelp: "Hilfe",
  appPasswordsHeading: "App-Passwörter",
  opdsHeading: "Bücher laden (OPDS)",
  opdsAddress: "OPDS-Katalogadresse",
  opdsCopied: "Katalogadresse kopiert",
  syncHeading: "Mit KOReader synchronisieren",
  syncIntro:
    "Lies in KOReader und Hootshelf dort weiter, wo du aufgehört hast.",
  addressLabel: "Adresse",
  syncAddress: "Sync-Adresse für KOReader",
  syncAddressCopied: "Sync-Adresse kopiert",
  syncSetup: "KOReader einrichten",
  syncNeedsFirst: "Erstelle zuerst ein App-Passwort.",
  syncNeedsNew:
    "Erstelle zuerst ein neues App-Passwort. Ältere können nicht synchronisieren.",
  syncMenuEntry: "Fortschrittssynchronisierung",
  syncStep1:
    "Öffne ein Buch, das du aus Hootshelf geladen hast, dann im Werkzeug-Reiter „<b>Fortschrittssynchronisierung</b>“.",
  syncStep2: "„<b>Eigener Sync-Server</b>“: Gib die Sync-Adresse ein.",
  syncStep3:
    "„<b>Registrieren / Einloggen</b>“: {{email}}, App-Passwort, dann „<b>Einloggen</b>“, nicht „Registrieren“.",
  syncStep4:
    "Schalte „<b>Dokumente automatisch synchron halten</b>“ ein, dann „<b>Übertrage jetzt den Fortschritt von diesem Gerät</b>“.",
  syncDone:
    "Das Buch steht dann unter „Lesen“. Öffnest du eines, trägt Hootshelf es als begonnen ein, und auf der letzten Seite als gelesen.",
  appPasswordName: "Geräte- oder App-Name",
  appPasswordPlaceholder: "z. B. KOReader",
  appPasswordCreate: "Erstellen",
  appPasswordCreatedTitle: "Neues App-Passwort",
  appPasswordShownOnce: "Wird nur einmal angezeigt. Leerzeichen sind egal.",
  appPasswordCopy: "Passwort kopieren",
  appPasswordCopied: "App-Passwort kopiert",
  appPasswordCopyFailed:
    "Das Passwort konnte nicht kopiert werden. Es ist markiert, kopiere es selbst.",
  appPasswordEmpty: "Noch keine App-Passwörter.",
  appPasswordCreatedAt: "Erstellt am {{date}}",
  appPasswordLastUsed: "Zuletzt genutzt am {{date}}",
  appPasswordNeverUsed: "Noch nie genutzt",
  appPasswordDownloadOnly: "Nur zum Laden, ohne Synchronisieren",
  appPasswordUnknownBook: "{{date}}: unbekanntes Buch gesendet",
  appPasswordRevoke: "Widerrufen",
  revokeTitle: "„{{name}}“ widerrufen?",
  revokeText: "Der Zugriff endet sofort.",
  appPasswordRevoked: "App-Passwort widerrufen",
  assistantsTitle: "Assistenten und Skripte",
  assistantsIntro:
    "Lass einen KI-Assistenten oder ein Skript deine Bibliothek nutzen, in deinem Namen.",
  apiKeysHeading: "API-Schlüssel",
  apiKeyName: "Name",
  apiKeyPlaceholder: "z. B. Claude",
  apiKeyAccess: "Zugriff",
  apiKeyWrite: "Lesen und schreiben",
  apiKeyRead: "Nur lesen",
  apiKeyCreatedTitle: "Neuer API-Schlüssel: {{name}}",
  apiKeyShownOnce: "Wird nur einmal angezeigt.",
  apiKeyCopy: "Schlüssel kopieren",
  apiKeyCopied: "API-Schlüssel kopiert",
  apiKeyCopyFailed:
    "Das Kopieren ist fehlgeschlagen. Der Schlüssel ist markiert, kopiere ihn selbst.",
  apiKeyEmpty: "Noch keine API-Schlüssel.",
  apiKeyRevoked: "API-Schlüssel widerrufen",
  assistantsHelp: "Hilfe",
  connectHeading: "Assistenten verbinden",
  mcpAddress: "MCP-Adresse",
  mcpCopied: "MCP-Adresse kopiert",
  claudeCodeCommand: "Befehl für Claude Code",
  claudeCodeCopied: "Befehl kopiert",
  claudeCodeCopyFailed:
    "Der Befehl konnte nicht kopiert werden. Er ist markiert, kopiere ihn selbst.",
  claudeCodeKey: "dein Schlüssel",
  mcpPublicHint:
    "Chat-Apps erreichen diese Adresse nur, wenn sie öffentlich ist und HTTPS verwendet.",
  mcpPrivacyHint:
    "Was ein Assistent liest, geht an das Unternehmen, das ihn betreibt.",
} satisfies Translation<"account">;
