import type { Translation } from "../types.ts";

export default {
  title: "Buscar o añadir",
  scan: "Escanear",
  scanStack: "Escanea una pila",
  scanHint: "Apunta a un código de barras tras otro",
  otherWays: "Otras formas",
  addFile: "Añadir un archivo de libro electrónico o audiolibro",
  byHandRow: "Introducir un libro a mano",
  lately: "Vistos hace poco",
  yours: "En tu biblioteca",
  all_one: "Ver el {{count}} libro",
  all_other: "Los {{count}} libros",
  addHeading: "Añadir a tu biblioteca",
  add: "Añadir",
  addBook: "Añadir {{title}}",
  searching: "Buscando en los catálogos…",
  nothing: "Nada que se llame «{{q}}»",
  nothingHint:
    "Prueba con parte del título, el autor o el número bajo el código de barras.",
  enterByHand: "Introducirlo a mano",
  offline:
    "No se llega a tu servidor. Los libros que aún no tienes se podrán buscar cuando vuelva.",
  keep: "Guardar para más tarde",
  listed: "Este ISBN está en la lista de escaneos por añadir.",
  mine_one: "{{count}} libro en tu biblioteca",
  mine_other: "{{count}} libros en tu biblioteca",
  toAdd_one: "{{count}} para añadir",
  toAdd_other: "{{count}} para añadir",
  removeText: "Quitar la búsqueda «{{q}}»",
  where: {
    reading: "Leyendo",
    onPhone: "En este teléfono",
    ebook: "Libro electrónico",
    audiobook: "Audiolibro",
  },
} satisfies Translation<"find">;
