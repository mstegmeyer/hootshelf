import type { Translation } from "../types.ts";

export default {
  title: "Utenti",
  add: "Aggiungi utente",
  addTitle: "Aggiungi un utente",
  addSubmit: "Aggiungi utente",
  emailTaken: "Esiste già un utente con questa e-mail.",
  roles: { admin: "Admin", member: "Membro" },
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
  detailsCopy: "Copia",
  detailsShare: "Condividi",
  detailsCopied: "Dati di accesso copiati",
  detailsCopyFailed:
    "Impossibile copiare i dati di accesso. Il testo è già selezionato: copialo a mano.",
  detailsMessageLabel: "Testo da inviare",
  detailsMessage:
    "Il tuo account Hootshelf: {{address}} · {{email}} · password {{password}}. Puoi cambiare la password in Account.",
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
  wishlistLinks: {
    title: "Link alle liste dei desideri",
    label: "Consenti a chi non ha un account di aprire le liste dei desideri",
    hint: "Il server deve essere raggiungibile da fuori casa.",
    demo: "Nella demo non è possibile modificare le impostazioni di condivisione.",
    offTitle: "Disattivare i link alle liste dei desideri?",
    offText:
      "I link già inviati non funzionano finché non riattivi l’opzione. Nel frattempo “Condividi lista” propone la lista come testo.",
    offAction: "Disattiva",
  },
  defaultLanguage: {
    title: "Lingua dei nuovi utenti",
    intro:
      "Chi aggiungi inizia con questa lingua e può cambiarla in “Impostazioni” > “Account”. Gli utenti esistenti mantengono la loro.",
    demo: "Nella demo non si può modificare.",
  },
  loadMore: "Carica altri",
  menu: "Altre azioni per {{name}}",
  done: "Fine",
} satisfies Translation<"users">;
