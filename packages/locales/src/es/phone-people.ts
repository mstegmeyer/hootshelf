import type { Translation } from "../types.ts";

export default {
  add: "Prestar un libro o añadir a alguien",
  addBorrowed: "Añadir un libro que te han prestado",
  addPerson: "Añadir a alguien",
  nothingAway: "No hay nada prestado, y nada de aquí es de otra persona.",
  person: {
    has_one: "tiene {{count}} libro",
    has_other: "tiene {{count}} libros",
    lentYou_one: "te ha prestado {{count}} libro",
    lentYou_other: "te ha prestado {{count}} libros",
  },
  card: {
    sinceToday: "Desde hoy",
    late_one: "{{count}} día de retraso",
    late_other: "{{count}} días de retraso",
    itsPlace: "Su sitio: {{place}}",
    noPlace: "Todavía no tiene sitio",
    hasItAgain: "{{name}} lo tiene otra vez",
  },
  before: {
    title: "Personas a las que ya prestaste algo",
    last: "la última vez en {{month}}",
    lastOn: "último préstamo: {{date}}",
    never: "ningún préstamo todavía",
  },
  contact: {
    lend: "Prestar un libro a {{name}}",
    delete: "Eliminar a {{name}}",
    exists: "Ya hay alguien que se llama {{name}}",
    gone: "Esta persona ya no está en tu lista.",
  },
  member: {
    finished: "Lo último que terminó",
    year: "Todo lo que {{name}} leyó en {{year}}",
    gone: "Esta persona ya no forma parte de tu hogar.",
  },
  wishlist: {
    title: "Tu lista de deseos",
    explain: "Lo que te gustaría que te regalaran. Se abre sin tener cuenta.",
  },
  history: "Préstamos anteriores",
} satisfies Translation<"phone-people">;
