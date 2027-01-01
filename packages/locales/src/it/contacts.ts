import type { Translation } from "../types.ts";

export default {
  title: "Persone",
  explain:
    "Le persone a cui presti libri, o da cui li prendi in prestito, sono solo nomi. Non hanno bisogno di un account.",
  none: "Ancora nessuno.",
  has: "Ha {{count}} dei tuoi libri",
  add: "Aggiungi una persona",
  addSubmit: "Aggiungi",
  name: "Nome",
  menu: "Altre azioni per {{name}}",
  rename: "Rinomina",
  renameTitle: "Rinomina {{name}}",
  save: "Salva",
  delete: "Elimina",
  hasLoans:
    "Ci sono ancora prestiti con questa persona, in corso o restituiti.",
  deleted: "Hai eliminato {{name}}",
  exists: "Esiste già una persona con questo nome.",
  picker: {
    find: "Trova o aggiungi una persona",
    someoneElse: "Qualcun altro…",
    label: "Persona",
  },
} satisfies Translation<"contacts">;
