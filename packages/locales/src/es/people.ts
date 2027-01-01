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
  has: {
    since: "Tiene <1>{{title}}</1> desde el {{date}}",
    sinceToday: "Tiene <1>{{title}}</1> desde hoy",
    due: "Tiene <1>{{title}}</1> desde el {{date}}, vence el {{due}}",
    dueSinceToday: "Tiene <1>{{title}}</1> desde hoy, vence el {{due}}",
    overdue_one:
      "Tiene <1>{{title}}</1> desde el {{date}}, <2>con retraso: vencía el {{due}}, hace {{count}} día</2>",
    overdue_other:
      "Tiene <1>{{title}}</1> desde el {{date}}, <2>con retraso: vencía el {{due}}, hace {{count}} días</2>",
  },
  lentUs: {
    since: "Te prestó <1>{{title}}</1> el {{date}}",
    sinceToday: "Te ha prestado <1>{{title}}</1> hoy",
    due: "Te ha prestado <1>{{title}}</1>, vence el {{due}}",
    overdue_one:
      "Te ha prestado <1>{{title}}</1>, <2>con retraso: vencía el {{due}}, hace {{count}} día</2>",
    overdue_other:
      "Te ha prestado <1>{{title}}</1>, <2>con retraso: vencía el {{due}}, hace {{count}} días</2>",
  },
  itsPlace: "Su sitio: {{place}}",
  home: {
    title: "En casa",
    invite: "Invitar a alguien",
    you: "Tú",
    reads: "Lee {{title}}",
    readsNothing: "Ahora no lee nada",
    youRead: "Lees {{title}}",
    youReadNothing: "Ahora no lees nada",
  },
  wishes: "Lo que desea cada uno",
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
