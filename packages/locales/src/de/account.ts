import type { Translation } from "../types.ts";

export default {
  title: "Konto",
  subtitle: "Dein Name und dein Passwort",
  serverTitle: "Server",
  serverIntro:
    "Aktualisiere die Adresse, wenn dein Server auf einen anderen Host oder Port umgezogen ist. Um einen anderen Server zu nutzen, melde dich ab.",
  serverSaved: "Die Serveradresse wurde geändert.",
  expired: "Deine Sitzung ist abgelaufen. Melde dich erneut an.",
  differentServer: "Diese Adresse gehört zu einem anderen Server oder Konto.",
  needsSetup:
    "Diese Adresse gehört nicht zu deinem aktuellen Server, oder deine Sitzung ist abgelaufen. Melde dich ab, um dich mit einem anderen Server zu verbinden.",
  nameTitle: "Name",
  nameSaved: "Dein Name wurde geändert.",
  passwordTitle: "Passwort",
  passwordIntro:
    "Wenn du dein Passwort änderst, wirst du auf deinen anderen Geräten abgemeldet.",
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
  dataTitle: "Import & Export",
  readingImportTitle: "Leseverlauf importieren",
  readingImportIntro:
    "Übernehme Bücher, Daten, Bewertungen und Notizen aus einem Goodreads- oder StoryGraph-CSV-Export. Importe legen nur Leseeinträge für dein Konto an.",
  readingImportAction: "Leseverlauf importieren",
  opdsTitle: "E-Reader (OPDS)",
  opdsIntro:
    "Durchsuche und lade E-Books in Apps wie KOReader, Thorium oder Moon+ Reader. Erstelle ein App-Passwort, statt dein echtes Passwort im Reader einzugeben.",
  opdsAddress: "OPDS-Katalogadresse:",
  opdsCopied: "Katalogadresse kopiert",
  appPasswordName: "Geräte- oder App-Name",
  appPasswordPlaceholder: "z. B. KOReader",
  appPasswordCreate: "App-Passwort erstellen",
  appPasswordCreatedTitle: "Neues App-Passwort",
  appPasswordCreatedHint:
    "Kopiere dieses Passwort jetzt. Es wird nicht noch einmal angezeigt. Melde dich mit {{email}} und diesem Passwort an.",
  appPasswordCopy: "Passwort kopieren",
  appPasswordCopied: "App-Passwort kopiert",
  appPasswordCopyFailed:
    "Das Passwort konnte nicht kopiert werden. Es ist markiert, kopiere es selbst.",
  appPasswordEmpty: "Noch keine App-Passwörter.",
  appPasswordCreatedAt: "Erstellt am {{date}}",
  appPasswordLastUsed: "Zuletzt genutzt am {{date}}",
  appPasswordNeverUsed: "Noch nie genutzt",
  appPasswordRevoke: "Widerrufen",
  appPasswordRevoked: "App-Passwort widerrufen",
} satisfies Translation<"account">;
