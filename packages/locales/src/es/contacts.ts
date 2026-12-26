import type { Translation } from "../types.ts";

export default {
  title: "Personas",
  explain:
    "Las personas a las que prestas libros o que te los prestan son solo nombres. No necesitan una cuenta.",
  none: "Todavía no hay nadie.",
  has: "Tiene {{count}} de tus libros",
  lentYou: "te prestó {{count}}",
  onlyLentYou: "Te prestó {{count}}",
  noLoans: "Sin préstamos pendientes",
  add: "Añadir una persona",
  addSubmit: "Añadir",
  name: "Nombre",
  menu: "Opciones de {{name}}",
  rename: "Cambiar nombre",
  renameTitle: "Cambiar el nombre de {{name}}",
  save: "Guardar",
  delete: "Eliminar",
  deleteTitle: "¿Eliminar a {{name}}?",
  deleteText:
    "Solo se pueden eliminar personas sin préstamos, ni pendientes ni devueltos.",
  inUse: "{{name}} todavía aparece en préstamos y no se puede eliminar.",
  exists: "Ya hay una persona con este nombre.",
  picker: {
    find: "Buscar o añadir una persona",
    someoneElse: "Otra persona…",
    add: "Nueva persona “{{name}}”",
    recent: "Últimos préstamos",
    everyone: "Todos",
    label: "Persona",
    newPerson: "Nueva persona",
    newName: "Nombre de la nueva persona",
  },
} satisfies Translation<"contacts">;
