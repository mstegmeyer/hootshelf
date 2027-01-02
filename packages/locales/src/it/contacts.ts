import type { Translation } from "../types.ts";

export default {
  title: "Persone",
  explain:
    "Le persone a cui presti libri, o da cui li prendi in prestito, sono solo nomi. Non hanno bisogno di un account.",
  none: "Ancora nessuno.",
  has: "Ha {{count}} dei tuoi libri",
  lentYou: "tu hai {{count}} dei suoi",
  onlyLentYou: "Hai {{count}} dei suoi libri",
  noLoans: "Nessun prestito in corso",
  add: "Aggiungi una persona",
  addSubmit: "Aggiungi",
  name: "Nome",
  menu: "Altre azioni per {{name}}",
  rename: "Rinomina",
  renameTitle: "Rinomina {{name}}",
  save: "Salva",
  delete: "Elimina",
  deleteTitle: "Eliminare {{name}}?",
  deleteText:
    "Si possono eliminare solo le persone senza prestiti, né in corso né restituiti.",
  inUse: "{{name}} compare ancora nei prestiti: impossibile eliminare.",
  hasLoans:
    "Ci sono ancora prestiti con questa persona, in corso o restituiti.",
  deleted: "Hai eliminato {{name}}",
  exists: "Esiste già una persona con questo nome.",
  picker: {
    find: "Trova o aggiungi una persona",
    someoneElse: "Qualcun altro…",
    add: "Nuova persona “{{name}}”",
    recent: "Ultimi prestiti",
    everyone: "Tutti",
    label: "Persona",
    newPerson: "Nuova persona",
  },
} satisfies Translation<"contacts">;
