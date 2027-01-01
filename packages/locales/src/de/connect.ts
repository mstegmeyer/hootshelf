import type { Translation } from "../types.ts";

export default {
  title: "Mit deiner Bibliothek verbinden",
  intro: "Gib die Adresse des Servers ein, auf dem deine Bibliothek läuft.",
  address: "Serveradresse",
  addressPlaceholder: "books.example.net",
  connect: "Verbinden",
  tryAgain: "Erneut versuchen",
  found: "Server gefunden · Version {{version}}",
  setupInBrowser:
    "Dieser Server hat noch keinen Administrator. Lege das Administratorkonto im Webbrowser an und melde dich dann hier an.",
  openInBrowser: "Im Browser öffnen",
  checkAgain: "Erneut prüfen",
  scanQr: "QR-Code scannen",
  scanQrPrompt:
    "Öffne Hootshelf im Webbrowser und richte die Kamera auf den QR-Code. Er steht in den Einstellungen unter „Geräte“, bei einem älteren Server unter „Apps & E-Reader“ oder „Konto“.",
  scanQrCancel: "Abbrechen",
  scanQrDenied:
    "Die Kamera ist nicht erlaubt. Erlaube sie in den Einstellungen oder tippe die Adresse ein.",
  scanQrDeniedAndroid:
    "Die Kamera ist nicht erlaubt. Erlaube sie oder tippe die Adresse ein.",
  scanQrAllow: "Kamera erlauben",
  scanQrSettings: "Einstellungen öffnen",
  invalidLink:
    "Das ist kein Hootshelf-Verbindungscode. Verwende den QR-Code in den Einstellungen der Web-App unter „Geräte“, bei einem älteren Server unter „Apps & E-Reader“ oder „Konto“.",
  otherServer: {
    title: "Mit einem anderen Server verbinden?",
    text: "Der Link oder Code führt zu {{server}} statt zu {{current}}. Fahre nur fort, wenn du das erwartet hast.",
  },
  plainHttp:
    "Diese Adresse ist nicht verschlüsselt (http://). Wer ein WLAN betreibt oder abhört, mit dem sich dein Telefon verbindet, kann in dein Konto gelangen. Eine Adresse mit https:// verhindert das.",
  problems: {
    invalidAddress:
      "Gib die Adresse deines Servers ein, zum Beispiel books.example.net.",
    needsHTTPS:
      "Diese Adresse liegt außerhalb deines Heimnetzes, deshalb ist HTTPS nötig. Verwende eine Adresse, die mit https:// beginnt.",
    unreachable:
      "Der Server ist nicht erreichbar. Prüfe die Adresse und ob der Server läuft.",
    noAnswer: "Keine Antwort innerhalb von {{seconds}} Sekunden.",
    notHootshelf: "Unter dieser Adresse läuft kein Hootshelf-Server.",
    updateServer:
      "Diese App braucht einen neueren Server. Aktualisiere Hootshelf auf deinem Server und versuche es dann erneut.",
    updateApp:
      "Dieser Server braucht eine neuere Version der App. Aktualisiere die App und versuche es dann erneut.",
  },
} satisfies Translation<"connect">;
