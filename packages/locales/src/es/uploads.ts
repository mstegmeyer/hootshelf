import type { Translation } from "../types.ts";

export default {
  progress: "{{percent}}\u00a0% subido",
  file: "Archivo {{number}} de {{count}}",
  cancel: "Cancelar",
  continuing: "Se reanuda una subida anterior.",
  openBook: "Abrir ese libro",
  incomplete: "La subida no está completa.",
  beyondEnd:
    "El audiolibro es más corto que el tiempo de escucha ya registrado. Primero quita o corrige ese progreso.",
  waiting: "Esperando para subir",
  cancelled: "Subida cancelada",
  again: "Subir de nuevo",
  retry: "Reintentar",
  ready: "{{name}} ya está aquí",
  whichBook: "¿Qué libro es?",
  openIt: "Abrirlo",
  replace: {
    ebook: "¿Sustituir el archivo {{format}} de {{title}}?",
    audiobook: "¿Sustituir el audiolibro de {{title}}?",
    keep: "Conservar el anterior",
  },
  hasOne: {
    ebook: "{{title}} ya tiene un archivo {{format}}.",
    audiobook: "{{title}} ya tiene un audiolibro.",
  },
  done: {
    ebook: "{{title}} ya tiene su libro electrónico",
    audiobook: "{{title}} ya tiene su audiolibro",
  },
  ebook: {
    stopped:
      "La subida se interrumpió. Elige de nuevo el mismo archivo para continuar.",
    unsupported: "Solo se pueden añadir archivos EPUB y PDF.",
    unreadable: "No se pudo leer este archivo. Puede que esté dañado.",
    tooLarge: "Este archivo es demasiado grande.",
    duplicate: "Este archivo ya está en la biblioteca.",
  },
  audiobook: {
    stopped:
      "La subida se interrumpió. Elige de nuevo los mismos archivos para continuar.",
    unsupported: "Solo se pueden añadir archivos MP3, M4A y M4B.",
    unreadable: "No se pudo leer un archivo. Puede que esté dañado.",
    tooLarge: "Un archivo es demasiado grande.",
    duplicate: "Este audiolibro ya está en la biblioteca.",
  },
} satisfies Translation<"uploads">;
