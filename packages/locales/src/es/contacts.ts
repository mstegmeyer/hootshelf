import type { Translation } from "../types.ts";

export default {
  title: "Personas",
  explain:
    "Las personas a las que prestas libros o que te los prestan son solo nombres. No necesitan una cuenta.",
  none: "Todavía no hay nadie.",
  has: "Tiene {{count}} de tus libros",
  add: "Añadir una persona",
  addSubmit: "Añadir",
  name: "Nombre",
  menu: "Opciones de {{name}}",
  rename: "Cambiar nombre",
  renameTitle: "Cambiar el nombre de {{name}}",
  save: "Guardar",
  delete: "Eliminar",
  hasLoans: "Todavía hay préstamos con esta persona, pendientes o devueltos.",
  deleted: "Has eliminado a {{name}}",
  exists: "Ya hay una persona con este nombre.",
  picker: {
    find: "Buscar o añadir una persona",
    someoneElse: "Otra persona…",
    label: "Persona",
  },
} satisfies Translation<"contacts">;
