import type { Translation } from "../types.ts";

export default {
  demoNotice: "En la demo no se pueden cambiar los patrones.",
  layouts: {
    label: "Estructura",
    title: "Autor / Título",
    series: "Autor / Serie / Título",
    flat: "Sin carpetas de autor",
    own: "Patrones propios",
  },
  ownHint: "Formados con palabras como {author} y {title}",
  withoutSeries: "Sin serie: {{path}}",
  fields: {
    ebook: "E-books",
    audiobook: "Audiolibros en un solo archivo",
    tracks: "Audiolibros en varios archivos",
  },
  insertWord: "Insertar una palabra",
  wordsOpen:
    "La lista de palabras está abierta. Pulsa la flecha abajo para elegir una.",
  wordsHint:
    "Si un libro no tiene serie, {series} y {number - } se omiten, guion incluido.",
  preview: "Vista previa",
  hidePreview: "Ocultar vista previa",
  noSeries: "(sin serie)",
  more: "y {{count}} más",
  move: {
    ebooks_one: "{{count}} e-book",
    ebooks_other: "{{count}} e-books",
    audiobooks_one: "{{count}} audiolibro",
    audiobooks_other: "{{count}} audiolibros",
    title: "¿Mover {{files}}?",
    titleBoth: "¿Mover {{ebooks}} y {{audiobooks}}?",
    synced:
      "Las carpetas que sincronizas, por ejemplo con un lector de e-books, se vuelven a sincronizar.",
    now: "Ahora",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Después",
    confirm: "Guardar y mover",
  },
  moving: "Moviendo {{done}} de {{total}}",
  saved: "Guardado",
  notMoved_one:
    "No se pudo mover {{count}} archivo. El registro del servidor dice por qué.",
  notMoved_other:
    "No se pudieron mover {{count}} archivos. El registro del servidor dice por qué.",
  checking: "Comprobando los archivos…",
  errors: {
    filesMoving:
      "No se ha guardado nada porque se estaban moviendo archivos. Vuelve a guardar cuando terminen.",
    invalidPattern:
      "El servidor no acepta estos patrones. Vuelve a cargar la página.",
  },
  problems: {
    empty: "Escribe un patrón o elige una estructura.",
    tooLong: "Un patrón tiene como máximo 200 caracteres.",
    brace: "Falta la pareja de una llave.",
    severalWords: "En un par de llaves solo cabe una palabra: {{part}}",
    unknownWord: "La palabra {{part}} no existe.",
    use: "Usar {{word}}",
    slashInBraces: "Pon la / fuera de las llaves: {{part}}",
    noTitle: "Añade {title} para que cada libro tenga su propio nombre.",
    noFolder:
      "Añade una / después de {title} para que los archivos compartan una carpeta.",
    noTrack: "Añade {track} para que cada archivo tenga su propio nombre.",
    trackBeforeFolder: "Pon {{part}} después de la carpeta con {title}.",
  },
} satisfies Translation<"file-patterns">;
