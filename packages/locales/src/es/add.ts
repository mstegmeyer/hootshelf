import type { Translation } from "../types.ts";

const add = {
  back: "Volver a los resultados",
  another: "Añadir otro",
  keep: {
    switch: "Seguir añadiendo",
    next: "El siguiente: título o ISBN",
    tray: "Recién añadidos",
    adding: "Añadiendo…",
  },
  where: {
    here: "Tuyo, en {{place}}",
    noPlace: "Tuyo, sin lugar",
    lent: "Tuyo, lo tiene {{person}}",
    ebook: "Tuyo, como libro electrónico",
    audiobook: "Tuyo, como audiolibro",
    borrowed: "Prestado por {{person}}",
  },
  edition: {
    ask: "¿Cuál tienes en la mano?",
    mine: "Tienes este",
    other: "Es otro libro",
    choose: "Primero elige el que tienes.",
    pages_one: "{{count}} página",
    pages_other: "{{count}} páginas",
  },
  whose: {
    ours_one: "Es nuestro",
    ours_other: "Nuestros",
    more: "Un ejemplar más",
    wishlist: "Lista de deseos",
    is_one: "Este libro está",
    is_other: "Estos libros están",
    where_one: "¿Dónde va?",
    where_other: "¿Dónde van?",
    without: "Sin lugar",
    elsewhere: "Otro lugar",
    who_one: "¿De quién es?",
    who_other: "¿De quién son?",
    wishHint:
      "Va a tu lista de deseos, que otros pueden ver si la compartes. No cuenta como tuyo.",
  },
  more: {
    title: "Más",
    reading: "Lo estoy leyendo",
    series: "Serie",
    position: "Número en la serie",
  },
  byHand: {
    noTitle: "Primero pon un título al libro.",
  },
  file: {
    goesWithChosen: "{{name}} va con el libro que elijas",
    leftOut_one:
      "Solo se pueden añadir libros electrónicos y archivos de audio. Se ha dejado fuera {{names}}.",
    leftOut_other:
      "Solo se pueden añadir libros electrónicos y archivos de audio. Se han dejado fuera {{names}}.",
    next: "Siguiente: {{name}}",
    nextMore_one: "Siguiente: {{name}}, {{count}} más",
    nextMore_other: "Siguiente: {{name}}, {{count}} más",
    folderHint: "Para una carpeta entera, mira en Ajustes, Archivos.",
    goesWith: "{{name}} va con {{title}}",
    dropped: "No se ha añadido {{name}}",
  },
  button: {
    place: "Añadir a {{place}}",
    library: "Añadir a tu biblioteca",
    borrowed: "Añadir como prestado por {{person}}",
    borrowedNobody: "Añadir como prestado",
    wish: "Poner en mi lista de deseos",
  },
  done: {
    place: "En {{place}}",
    library: "En tu biblioteca",
    borrowed: "Prestado",
    wish: "En tu lista de deseos",
    kept: "Guardado para después",
  },
  added: {
    place: "{{title}} está en {{place}}",
    library: "{{title}} está en tu biblioteca",
    borrowed: "{{title}} te lo ha prestado {{person}}",
    wish: "{{title}} está en tu lista de deseos",
    noStatus: "{{message}}. No está marcado como que lo estás leyendo.",
  },
} satisfies Translation<"add">;

export default add;
