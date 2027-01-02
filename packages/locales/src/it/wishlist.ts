import type { Translation } from "../types.ts";

export default {
  share: "Condividi lista",
  heading: "Lista dei desideri di {{name}}",
  dialog: {
    lead: "Chi ha il link vede la tua lista dei desideri anche senza account.",
    surprise:
      "Gli altri possono segnare cosa comprano. Tu non saprai cosa, quindi non aprire tu il link.",
    homeOnly:
      "Sembra che questo indirizzo funzioni solo in casa. Chi è fuori dalla tua rete non può aprirlo.",
    linkLabel: "Link alla tua lista dei desideri",
    create: "Crea link",
    createFailed: "Impossibile creare il link. Riprova.",
    copyText: "Copia come testo",
    sendText: "Invia come testo",
    message: "La mia lista dei desideri: {{url}}",
    linkNotCopied:
      "Impossibile copiare il link. È già selezionato: copialo a mano.",
    textNotCopied:
      "Impossibile copiare la lista. È già selezionata: copiala a mano.",
    notLoaded: "Impossibile caricare il link.",
    switchedOff: "Link disattivato",
    offline: "Sei offline. Connettiti al server per vedere o cambiare il link.",
    goingOff: "Il tuo link sta per essere disattivato",
    notSwitchedOff:
      "Non è stato possibile disattivare il link alla tua lista dei desideri. {{reason}}",
    linksOff:
      "Qui i link alle liste dei desideri sono disattivati. Puoi comunque inviare la tua lista come testo, e chi vive con te la vede in Hootshelf.",
  },
  newLink: {
    title: "Creare un nuovo link?",
    text: "Il vecchio link smetterà di funzionare per tutte le persone a cui l’hai inviato. I libri già presi restano segnati.",
    action: "Crea un nuovo link",
  },
  switchOff: {
    title: "Disattivare il link?",
    text: "Nessuno potrà più usarlo per aprire la tua lista dei desideri. Per chi vive con te, i libri già presi restano segnati.",
    action: "Disattiva link",
  },
  preview: {
    open: "Aperta a chiunque abbia il link",
    openHint: "Non serve un account.",
    surprise:
      "Non vedi che cosa hanno segnato gli altri. Meglio non aprire il link tu.",
    between: "Quali sono già presi resta tra gli altri.",
    closed: "Ora nessuno può aprirla.",
    find: "Trova un libro da desiderare",
    menu: "Altro per la lista dei desideri",
    share: "Condividi la lista",
    copy: "Copia",
    copied: "Copiato",
    send: "Invia",
    made: "Nuovo link",
    loading: "Caricamento…",
    newAddress: "Riattivato, avrà un nuovo indirizzo.",
    isNew: "Questo è il nuovo link.",
  },
  mark: {
    take: "Lo regalo io",
    taken: "Già preso",
    mine: "Lo regali tu",
    free: "Rendi di nuovo disponibile",
    undo: "Annulla",
    takeNamed: "Lo regalo io: {{title}}",
    freeNamed: "Rendi di nuovo disponibile: {{title}}",
    undoNamed: "Annulla: {{title}}",
    buyNamed: "Compra questo libro: {{title}}",
    marked: "Segnato. Ora per gli altri questo libro risulta già preso.",
    raced: "Qualcun altro ha appena segnato questo libro.",
    notSaved: "Non salvato. Controlla la connessione e riprova.",
  },
  freeConfirm: {
    title: "Rendere di nuovo disponibile questo libro?",
    text: "Forse qualcuno ha già comprato “{{title}}”. Rendilo disponibile solo se sai che non è così.",
    keep: "Lascia come preso",
  },
  page: {
    previewTitle: "Una lista dei desideri",
    short: "I libri che {{name}} vorrebbe avere.",
    intro:
      "I libri che {{name}} vorrebbe avere. Vuoi regalarne uno? Prima scegli “Lo regalo io”, così nessun altro lo compra. Poi compralo dove preferisci. {{name}} non vede quali libri scegli.",
    buyNote:
      "“Compra questo libro” apre una pagina web con link a varie librerie online. Lo sviluppatore riceve una commissione sugli acquisti in alcune di esse.",
    own: "Questa è la tua lista dei desideri, come la vedono gli altri. Tu non vedi quali libri sono già presi.",
    empty: "Al momento la lista è vuota.",
    goneTitle: "Questo link non funziona più",
    goneText: "Chiedine uno nuovo alla persona che te l’ha inviato.",
    failedTitle: "Impossibile caricare la lista dei desideri",
    failedText: "Controlla la connessione e riprova.",
    tooMany: "Troppi tentativi. Aspetta un minuto e riprova.",
  },
  household: {
    switchLabel: "Cosa mostrare",
    activity: "Attività",
    wishlists: "Liste dei desideri",
    hint: "Segna un libro che vuoi regalare, così nessuno lo compra due volte. Nessuno vede cosa è segnato nella propria lista.",
    count_one: "{{count}} libro",
    count_other: "{{count}} libri",
    empty: "Nessun’altra persona in casa ha un libro nella lista dei desideri.",
    notLoaded: "Impossibile caricare le liste dei desideri.",
    offline:
      "Sei offline. Connettiti al server per vedere cosa è già preso e per segnare un libro.",
  },
} satisfies Translation<"wishlist">;
