import type { Translation } from "../types.ts";

export default {
  badge_one: "Hoy, {{count}} cosa te espera",
  badge_other: "Hoy, {{count}} cosas te esperan",
  offline:
    "No se puede llegar a tu servidor. Lo que hagas se guarda en este teléfono.",
  waiting_one:
    "{{count}} cambio espera en este teléfono. Se enviará cuando estés en casa.",
  waiting_other:
    "{{count}} cambios esperan en este teléfono. Se enviarán cuando estés en casa.",
  pagesToGo_one: "queda {{value}} página",
  pagesToGo_other: "quedan {{value}} páginas",
  timeToGo: "quedan {{time}}",
  listen: "Escuchar",
  read: "Leer",
  logPages: "Anotar páginas",
  finished: "Lo he terminado",
  books: "Libros que estás leyendo",
  position: "{{title}}, {{at}} de {{count}}",
  count: "{{at}} de {{count}}",
  none: {
    title: "No hay ningún libro abierto",
    text: "Elige el siguiente entre lo que quieres leer.",
    choose: "Elegir un libro",
    add: "Añadir un libro",
  },
  needs: {
    title: "Te espera",
    stillHas: "{{name}} todavía tiene {{title}}",
    youStillHave: "Todavía tienes {{title}} de {{name}}",
    lentOn: "Prestado el {{since}}, vence el {{due}}",
    borrowedOn: "Tomado prestado el {{since}}, vence el {{due}}",
    moreTime: "Más tiempo",
    hasMore: "{{name}} tiene más tiempo",
    youHaveMore: "Tienes más tiempo",
    dueBack: "{{title}} debe volver el {{date}}",
    oneWeek: "Una semana más",
    twoWeeks: "Dos semanas más",
    fourWeeks: "Cuatro semanas más",
    activity_one: "{{count}} cosa que revisar",
    activity_other: "{{count}} cosas que revisar",
  },
  goal: {
    pagesLeft_one: "{{value}} página para tu objetivo",
    pagesLeft_other: "{{value}} páginas para tu objetivo",
    booksLeft_one: "{{value}} libro para tu objetivo",
    booksLeft_other: "{{value}} libros para tu objetivo",
    read: "Has leído {{current}} de {{target}}.",
    lastDay: "El año termina esta noche.",
    reached: "Has alcanzado tu objetivo",
    pagesOver:
      "{{value}} páginas este año, {{over}} más de las que te propusiste.",
    booksOver:
      "{{value}} libros este año, {{over}} más de los que te propusiste.",
    pagesEven: "{{value}} páginas este año, justo lo que te propusiste.",
    booksEven: "{{value}} libros este año, justo lo que te propusiste.",
  },
  house: {
    finished: "{{name}} terminó {{title}} {{when}}",
    started: "{{name}} empezó {{title}} {{when}}",
    abandoned: "{{name}} dejó {{title}} {{when}}",
    added: "{{name}} añadió {{title}} {{when}}",
    addedMany: "{{name}} añadió {{count}} libros {{when}}",
    onWeekday: "el {{day}}",
    onDate: "el {{day}}",
  },
} satisfies Translation<"today">;
