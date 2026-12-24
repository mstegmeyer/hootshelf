import type { Translation } from "../types.ts";

export default {
  title: "Persone",
  explain:
    "Le persone a cui presti libri, o da cui li prendi in prestito, sono solo nomi. Non hanno bisogno di un account.",
  none: "Ancora nessuno.",
  has: "Ha {{count}} dei tuoi libri",
  lentYou: "libri prestati a te: {{count}}",
  onlyLentYou: "Libri prestati a te: {{count}}",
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
  exists: "Esiste già una persona con questo nome.",
  picker: {
    label: "Persona",
    newPerson: "Nuova persona",
    newName: "Nome della nuova persona",
  },
} satisfies Translation<"contacts">;
