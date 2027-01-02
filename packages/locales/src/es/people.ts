import type { Translation } from "../types.ts";

export default {
  title: "Personas",
  addBorrowed: "Añadir un libro que te prestaron",
  away: {
    title: "Libros que están fuera",
    overdue: "{{count}} con retraso",
    empty: "Todos los libros están en casa.",
    showAll: "Mostrar todo ({{count}})",
  },
  counts: {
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
  home: {
    title: "Hogar",
    invite: "Invitar a alguien",
    you: "Tú",
    reads: "Lee {{title}}",
    readsNothing: "Ahora no lee nada",
    youRead: "Lees {{title}}",
    youReadNothing: "Ahora no lees nada",
  },
  wishes: "Todas las listas de deseos",
  noWishes: "Nadie tiene libros en su lista de deseos.",
  nothing: "Ahora no tienen nada tuyo",
  returned: {
    everything: "Todo lo que ha vuelto",
  },
  person: {
    lend: "Prestar un libro a {{name}}",
    delete: "Eliminar a {{name}}",
    exists: "Ya hay alguien que se llama {{name}}",
    renamePress: "Cambiar el nombre de {{name}}",
    nameEmpty: "El nombre no puede estar vacío.",
  },
  member: {
    finished: "Últimos terminados",
    year: "Todo lo que leyó {{name}} en {{year}}",
    yearYou: "Todo lo que leíste en {{year}}",
  },
  wishlist: {
    title: "Tu lista de deseos",
    add: "Añadir un deseo",
  },
  history: "Prestado antes",
} satisfies Translation<"people">;
