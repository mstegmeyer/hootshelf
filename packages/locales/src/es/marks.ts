import type { Translation } from "../types.ts";

export default {
  bookmarkPage: "Añadir marcador en esta página",
  bookmarkMoment: "Añadir marcador en este momento",
  removeBookmark: "Quitar marcador",
  pageBookmarked: "Esta página tiene un marcador",
  added: "Marcador añadido",
  removed: "Marcador quitado",
  undo: "Deshacer",
  addNote: "Añadir nota",
  editNote: "Editar nota",
  note: "Nota",
  done: "Listo",
  yourNote: "Tu nota",
  remove: "Quitar",
  bookmarks: "Marcadores",
  empty: "Todavía no hay marcadores",
  emptyReading:
    "Toca el icono del marcador mientras lees para guardar una página.",
  emptyListening:
    "Toca el icono del marcador mientras escuchas para guardar un momento.",
  failed: "No se pudo guardar el marcador.",
  backToPlace: "Volver a donde estabas",
  earlier: "De un archivo anterior",
  earlierText:
    "El archivo se reemplazó y estos pasajes no están en el nuevo. El texto y las notas se conservan.",
  noEbook:
    "Este libro ya no tiene archivo de e-book. Tus marcadores se conservan.",
  noAudiobook:
    "Este libro ya no tiene archivo de audiolibro. Tus marcadores se conservan.",
  yours: "Tus marcadores",
  count_one: "{{formatted}} marcador",
  count_other: "{{formatted}} marcadores",
  show: "Mostrar",
  page: "Página {{page}}",
  pageInApp: "Página {{page}} · se abre en la app del teléfono",
  notSent: "Marcador en {{title}}",
} satisfies Translation<"marks">;
