import type { Translation } from "../types.ts";

export default {
  name: "Leyendo ahora",
  wideName: "Leyendo ahora, ancho",
  description: "Los libros que estás leyendo o escuchando.",
  signedOut: "Inicia sesión en Hootshelf para ver lo que estás leyendo.",
  empty: "No hay nada en curso. Empieza un libro en Hootshelf.",
  pageOf: "Página {{page}} de {{total}}",
  page: "Página {{page}}",
  left: "Quedan {{time}}",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Tu libro",
    reading: "Página 96 de 240",
    listening: "Quedan 2 h 10 min",
  },
  notStarted: "Aún sin empezar",
} satisfies Translation<"widget">;
