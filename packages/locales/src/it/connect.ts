import type { Translation } from "../types.ts";

export default {
  title: "Connettiti alla tua biblioteca",
  intro: "Inserisci l’indirizzo del server che ospita la tua biblioteca.",
  address: "Indirizzo del server",
  addressPlaceholder: "books.example.net",
  connect: "Connetti",
  tryAgain: "Riprova",
  found: "Server trovato · versione {{version}}",
  setupInBrowser:
    "Questo server non ha ancora un amministratore. Crea l’account amministratore in un browser web, poi accedi qui.",
  openInBrowser: "Apri nel browser",
  checkAgain: "Controlla di nuovo",
  scanQr: "Scansiona codice QR",
  scanQrPrompt:
    "Apri Hootshelf in un browser web e inquadra il codice QR. Si trova nelle impostazioni, in “Dispositivi” o, su un server meno recente, in “App ed e-reader” o “Account”.",
  scanQrCancel: "Annulla",
  scanQrDenied:
    "L’accesso alla fotocamera non è consentito. Consentilo in Impostazioni o digita l’indirizzo.",
  scanQrDeniedAndroid:
    "L’accesso alla fotocamera non è consentito. Consentilo o digita l’indirizzo.",
  scanQrAllow: "Consenti fotocamera",
  scanQrSettings: "Apri Impostazioni",
  invalidLink:
    "Questo non è un codice di connessione di Hootshelf. Usa il codice QR nelle impostazioni dell’app web, in “Dispositivi” o, su un server meno recente, in “App ed e-reader” o “Account”.",
  otherServer: {
    title: "Vuoi connetterti a un altro server?",
    text: "Il link o il codice porta a {{server}} invece che a {{current}}. Continua solo se te lo aspettavi.",
  },
  plainHttp:
    "Questo indirizzo non è cifrato (http://). Chi gestisce o intercetta una rete Wi-Fi a cui si collega il tuo telefono può entrare nel tuo account. Un indirizzo con https:// lo impedisce.",
  problems: {
    invalidAddress:
      "Inserisci l’indirizzo del tuo server, per esempio books.example.net.",
    needsHTTPS:
      "Questo indirizzo è fuori dalla tua rete di casa, quindi la connessione richiede HTTPS. Usa un indirizzo che inizia con https://.",
    unreachable:
      "Il server non è raggiungibile. Controlla che l’indirizzo sia giusto e che il server sia in funzione.",
    noAnswer: "Nessuna risposta entro {{seconds}} secondi.",
    notHootshelf: "Il server a questo indirizzo non è un server Hootshelf.",
    updateServer:
      "Questa app richiede un server più recente. Aggiorna Hootshelf sul server, poi riprova.",
    updateApp:
      "Questo server richiede una versione più recente dell’app. Aggiorna l’app, poi riprova.",
  },
} satisfies Translation<"connect">;
