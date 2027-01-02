import type { Translation } from "../types.ts";

export default {
  title: "Utenti",
  add: "Aggiungi utente",
  addTitle: "Aggiungi un utente",
  addSubmit: "Aggiungi utente",
  emailTaken: "Esiste già un utente con questa e-mail.",
  roles: {
    admin: "Admin",
    member: "Membro",
  },
  added: "Creato: {{date}}",
  resetPassword: "Password",
  resetTitle: "Nuova password per {{name}}",
  resetDone: "La password di {{name}} è stata modificata.",
  newPassword: "Nuova password",
  showPassword: "Mostra password",
  generate: "Genera",
  copyPassword: "Copia password",
  passwordCopied: "Password copiata",
  passwordCopyFailed:
    "Impossibile copiare la password. È nel campo: copiala a mano.",
  detailsTitle: "Dati di accesso per {{name}}",
  detailsIntro:
    "Invia questi dati alla persona. La password viene mostrata solo ora e non viene conservata da nessuna parte.",
  detailsAddress: "Indirizzo",
  detailsEmail: "E-mail",
  detailsPassword: "Password",
  detailsCopied: "Dati di accesso copiati",
  detailsCopyFailed:
    "Impossibile copiare i dati di accesso. Il testo è già selezionato: copialo a mano.",
  detailsMessageLabel: "Testo da inviare",
  detailsMessage:
    "Il tuo account Hootshelf: {{address}} · {{email}} · password {{password}}. Puoi cambiare la password nelle impostazioni.",
  revokeKeys: "Revoca anche le password per le app e le chiavi API",
  revokeKeysHint:
    "Altrimenti i suoi e-reader, script e assistenti mantengono l’accesso.",
  resetSignsOut: "La sessione di {{name}} verrà chiusa su tutti i dispositivi.",
  makeAdmin: "Rendi admin",
  makeAdminTitle: "Dare a {{name}} il ruolo di admin?",
  makeAdminText:
    "{{name}} potrà gestire gli utenti: aggiungerli, reimpostare le loro password, cambiare i loro ruoli e rimuoverli.",
  removeAdmin: "Togli ruolo di admin",
  removeAdminTitle: "Togliere a {{name}} il ruolo di admin?",
  removeAdminText:
    "{{name}} manterrà il ruolo di membro, ma non potrà più gestire gli utenti.",
  lastAdmin: "Deve restare almeno un admin.",
  remove: "Rimuovi",
  removeTitle: "Rimuovere {{name}}?",
  removeText:
    "{{name}} non potrà più accedere e la sua cronologia di lettura verrà eliminata. I libri e le copie che ha aggiunto restano nella biblioteca. L’operazione non si può annullare.",
  removeSubmit: "Rimuovi utente",
  signIn: {
    title: "Chi può accedere",
    intro:
      "Gli amici a cui presti soltanto non hanno bisogno di un account. Sono in “Persone”.",
  },
  addSomeone: "Aggiungi qualcuno",
  everyone: "Per tutti in casa",
  wishlistLinks: {
    title: "Link alle liste dei desideri",
    hint: "Chi non ha un account può aprire una lista dei desideri che gli invii, se il server è raggiungibile da fuori casa. I link già inviati funzionano solo finché l’opzione è attiva.",
    demo: "Nella demo non è possibile modificare le impostazioni di condivisione.",
  },
  defaultLanguage: {
    title: "Lingua per le persone nuove",
    intro: "Possono cambiarla in seguito.",
    demo: "Nella demo non si può modificare.",
  },
  signsInNow: "{{name}} ora può accedere. Invia questo a {{name}}:",
  shownOnce: "Viene mostrato una sola volta.",
  sent: "L’ho inviato",
  choosePassword: "Scegli tu la password",
  addNamed: "Aggiungi {{name}}",
  emailInUse: "Qualcuno ha già questa e-mail.",
  removeAccount:
    "L’account di {{name}} viene eliminato, con cronologia di lettura, stelle, note, segnalibri e lista dei desideri.",
  removeStays: "I libri della biblioteca, i luoghi e i prestiti restano.",
  removeKeep: "Tieni {{name}}",
  copyAll: "Copia tutto",
  loadMore: "Carica altri",
  menu: "Altre azioni per {{name}}",
  done: "Fine",
} satisfies Translation<"users">;
