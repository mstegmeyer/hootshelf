import type { Translation } from "../types.ts";

export default {
  title: "Verbinden met je bibliotheek",
  intro: "Vul het adres in van de server waarop je bibliotheek draait.",
  address: "Serveradres",
  addressPlaceholder: "books.example.net",
  connect: "Verbinden",
  tryAgain: "Opnieuw proberen",
  found: "Server gevonden · versie {{version}}",
  setupInBrowser:
    "Deze server heeft nog geen beheerder. Maak het beheerdersaccount aan in een webbrowser en log daarna hier in.",
  openInBrowser: "Openen in browser",
  checkAgain: "Opnieuw controleren",
  scanQr: "QR-code scannen",
  scanQrPrompt:
    "Open Hootshelf in een webbrowser en richt de camera op de QR-code. Die staat in de instellingen onder “Apparaten” of, bij een oudere server, onder “Apps en e-readers” of “Account”.",
  scanQrCancel: "Annuleren",
  scanQrDenied:
    "De app heeft geen toegang tot de camera. Geef toegang in Instellingen of typ het adres.",
  scanQrDeniedAndroid:
    "De app heeft geen toegang tot de camera. Geef toegang of typ het adres.",
  scanQrAllow: "Camera toestaan",
  scanQrSettings: "Instellingen openen",
  invalidLink:
    "Dit is geen verbindingscode van Hootshelf. Gebruik de QR-code in de instellingen van de webapp, onder “Apparaten” of, bij een oudere server, onder “Apps en e-readers” of “Account”.",
  otherServer: {
    title: "Verbinden met een andere server?",
    text: "De link of code leidt naar {{server}} in plaats van {{current}}. Ga alleen door als je dit verwachtte.",
  },
  plainHttp:
    "Dit adres is niet versleuteld (http://). Wie een wifi-netwerk beheert of afluistert waarmee je telefoon verbinding maakt, kan in je account komen. Een adres met https:// voorkomt dat.",
  problems: {
    invalidAddress:
      "Vul het adres van je server in, bijvoorbeeld books.example.net.",
    needsHTTPS:
      "Dit adres ligt buiten je thuisnetwerk, dus is er HTTPS nodig. Gebruik een adres dat begint met https://.",
    unreachable:
      "De server is niet bereikbaar. Controleer het adres en of de server draait.",
    noAnswer: "Geen antwoord binnen {{seconds}} seconden.",
    notHootshelf: "Op dit adres draait geen Hootshelf-server.",
    updateServer:
      "Deze app heeft een nieuwere server nodig. Werk Hootshelf op je server bij en probeer het opnieuw.",
    updateApp:
      "Deze server heeft een nieuwere versie van de app nodig. Werk de app bij en probeer het opnieuw.",
  },
} satisfies Translation<"connect">;
