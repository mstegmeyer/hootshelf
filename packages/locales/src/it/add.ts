import type { Translation } from "../types.ts";

const add = {
  back: "Torna ai risultati",
  another: "Aggiungine un altro",
  keep: {
    switch: "Continua ad aggiungere",
    next: "Il prossimo: titolo o ISBN",
    tray: "Appena aggiunti",
    adding: "Aggiunta in corso…",
  },
  where: {
    here: "Tuo, in {{place}}",
    noPlace: "Tuo, senza luogo",
    lent: "Tuo, ce l’ha {{person}}",
    ebook: "Tuo, come e-book",
    audiobook: "Tuo, come audiolibro",
    borrowed: "In prestito da {{person}}",
  },
  edition: {
    ask: "Quale hai in mano?",
    mine: "Hai questo",
    other: "È un altro libro",
    choose: "Prima scegli quello che hai.",
    pages_one: "{{count}} pagina",
    pages_other: "{{count}} pagine",
  },
  whose: {
    ours_one: "È nostro",
    ours_other: "Nostri",
    more: "Un’altra copia",
    wishlist: "Lista dei desideri",
    is_one: "Questo libro è",
    is_other: "Questi libri sono",
    where_one: "Dove va?",
    where_other: "Dove vanno?",
    without: "Senza luogo",
    elsewhere: "Altro luogo",
    who_one: "Di chi è?",
    who_other: "Di chi sono?",
    wishHint:
      "Va nella tua lista dei desideri, che gli altri vedono se la condividi. Non conta come tuo.",
  },
  more: {
    title: "Altro",
    reading: "Lo sto leggendo",
    series: "Serie",
    position: "Numero nella serie",
  },
  byHand: {
    noTitle: "Prima dai un titolo al libro.",
  },
  file: {
    goesWith: "{{name}} va con {{title}}",
    dropped: "{{name}} non è stato aggiunto",
  },
  button: {
    place: "Aggiungi a {{place}}",
    library: "Aggiungi alla tua biblioteca",
    borrowed: "Aggiungi come prestato da {{person}}",
    borrowedNobody: "Aggiungi come prestato",
    wish: "Metti nella mia lista dei desideri",
  },
  done: {
    place: "In {{place}}",
    library: "Nella tua biblioteca",
    borrowed: "Preso in prestito",
    wish: "Nella tua lista dei desideri",
    kept: "Tenuto per dopo",
  },
  added: {
    place: "{{title}} è in {{place}}",
    library: "{{title}} è nella tua biblioteca",
    borrowed: "{{title}} è in prestito da {{person}}",
    wish: "{{title}} è nella tua lista dei desideri",
    noStatus: "{{message}}. Non è segnato come in lettura.",
  },
} satisfies Translation<"add">;

export default add;
