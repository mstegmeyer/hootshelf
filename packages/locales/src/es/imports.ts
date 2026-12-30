import type { Translation } from "../types.ts";

export default {
  title: "Importar e-books",
  subtitle:
    "Archivos EPUB y PDF copiados en la carpeta de importación del servidor, o también una biblioteca de Calibre",
  empty:
    "La carpeta de importación no contiene e-books. Copia archivos EPUB o PDF, o una biblioteca de Calibre, en _import, dentro de la carpeta de e-books, y comprueba de nuevo.",
  inAudiobookFolder:
    "Algunos de estos e-books están en _import, dentro de la carpeta de audiolibros. A partir de la versión 2 ya no se buscarán allí: desde ahora, copia los e-books en _import, dentro de la carpeta de e-books.",
  checkAgain: "Comprobar de nuevo",
  reading: "Leyendo la carpeta de importación…",
  actionLabel: "Qué hacer con {{title}}",
  actions: {
    new: "Libro nuevo",
    attach: "Añadir a “{{title}}”",
    skip: "Omitir",
  },
  series: "Libro {{position}} de {{name}}",
  calibre: "Calibre",
  catalogues: "Catálogos",
  fetch: {
    action: "Buscar los detalles de {{title}} en los catálogos",
    revert: "Volver a los detalles que da {{source}}",
    files: "el archivo",
    notFound: "Este libro no aparece en ningún catálogo.",
    unavailable: "No se puede acceder a los catálogos. Inténtalo más tarde.",
    byIsbn: "Encontrado por ISBN.",
    otherBook: "El ISBN del archivo es de “{{title}}”.",
    byTitle: "Encontrado por título y autor.",
    chooseAnother: "Elegir otro",
    unsure: "Los catálogos no saben con seguridad qué libro es.",
    choose: "Elegir el libro",
    which: "¿Qué libro es?",
    pending_one:
      "{{count}} libro nuevo aún no tiene detalles de los catálogos.",
    pending_other:
      "{{count}} libros nuevos aún no tienen detalles de los catálogos.",
    start: "Buscar detalles",
    running: "Buscando detalles en los catálogos ({{done}} de {{total}})…",
    stop: "Detener búsqueda",
  },
  problems: {
    duplicate_file: "Ya está en la biblioteca",
    format_exists:
      "El libro correspondiente ya tiene un archivo en este formato",
    unsupported_file: "No es un EPUB ni un PDF",
    unreadable_file: "No se pudo leer el archivo",
    file_too_large: "Demasiado grande",
    isbn_taken: "Otro libro tiene este ISBN",
    not_found: "Ya no está en la carpeta de importación",
    other: "No se pudo añadir",
  },
  openBook: "Abrir libro",
  start_one: "Importar {{count}} libro",
  start_other: "Importar {{count}} libros",
  nothingChosen: "Nada elegido para importar",
  progress: "Importados: {{done}} de {{count}}",
  stop: "Detener",
  stopped:
    "Importación detenida. Lo que no se importó sigue en la carpeta de importación.",
  done_one: "{{count}} libro importado.",
  done_other: "{{count}} libros importados.",
  failed_one:
    "{{count}} no se pudo importar y sigue en la carpeta de importación:",
  failed_other:
    "{{count}} no se pudieron importar y siguen en la carpeta de importación:",
  toLibrary: "Ir a la biblioteca",
  audiobooks: {
    title: "Importar audiolibros",
    subtitle: "Audiolibros copiados en la carpeta de importación del servidor.",
    guide: "¿Vienes de Audible?",
    empty:
      "La carpeta de importación no contiene audiolibros. Cópialos en _import, dentro de la carpeta de audiolibros, espera a que termine la copia y comprueba de nuevo.",
    missing: "Falta: {{gaps}}.",
    gaps: {
      authors: "el autor",
      description: "la descripción",
      genre: "el género",
      publishedYear: "el año",
      cover: "la portada",
    },
    pending_one:
      "A {{count}} libro nuevo le faltan datos que quizá tengan los catálogos.",
    pending_other:
      "A {{count}} libros nuevos les faltan datos que quizá tengan los catálogos.",
    problems: {
      unreadable_file: "No se pudo leer un archivo. ¿Se está copiando todavía?",
      format_exists: "El libro correspondiente ya tiene un audiolibro",
      mixed_folder:
        "Archivos de varios audiolibros. Ordénalos en una carpeta por libro.",
      crowded_folder:
        "En esta carpeta también hay otros libros. Sácalos primero.",
      changed:
        "Los archivos han cambiado entretanto. Espera a que termine la copia y comprueba de nuevo.",
    },
  },
  readingHistory: {
    title: "Importar historial de lectura",
    subtitle: "Desde Goodreads o StoryGraph",
    uploadTitle: "Elige un archivo CSV exportado",
    uploadHint:
      "Sube un archivo CSV exportado de Goodreads o StoryGraph. No se añade nada hasta que revises y confirmes la vista previa.",
    chooseFile: "Elegir archivo CSV",
    parsing: "Leyendo el CSV y comparándolo con tu biblioteca…",
    unsupportedFormat:
      "No se reconoce este archivo como CSV exportado de Goodreads o StoryGraph.",
    emptyCsv: "Este archivo CSV no contiene libros para importar.",
    source: {
      goodreads: "Exportación de Goodreads",
      storygraph: "Exportación de StoryGraph",
    },
    filters: {
      all: "Todos ({{count}})",
      matched: "En la biblioteca ({{count}})",
      lookedUp: "En catálogos ({{count}})",
      notFound: "No encontrados ({{count}})",
      alreadyImported: "Ya importados ({{count}})",
    },
    lookup: {
      pending_one: "{{count}} libro aún sin buscar en los catálogos.",
      pending_other: "{{count}} libros aún sin buscar en los catálogos.",
      running: "Buscando detalles en los catálogos ({{done}} de {{total}})…",
      start: "Buscar en catálogos",
      resume: "Reanudar búsqueda",
      stop: "Detener búsqueda",
      unavailable:
        "No se pudo acceder a los catálogos. Puedes reanudar más tarde o importar con los datos del CSV.",
    },
    badges: {
      matchedIsbn: "En la biblioteca (ISBN)",
      matchedTitle: "En la biblioteca (título y autor)",
      lookedUp: "Encontrado en catálogos",
      notFound: "No encontrado en catálogos",
      pending: "Aún sin buscar",
      alreadyImported: "Ya está en tu historial de lectura",
    },
    statuses: {
      read: "Leído",
      reading: "Leyendo",
      want: "Por leer",
      abandoned: "Abandonado",
    },
    notices: {
      skipped_one:
        "{{count}} fila del archivo no tiene título y no se incluyó.",
      skipped_other:
        "{{count}} filas del archivo no tienen título y no se incluyeron.",
      repeated_one: "{{count}} libro aparece más de una vez en el archivo.",
      repeated_other: "{{count}} libros aparecen más de una vez en el archivo.",
      unreadable_one:
        "{{count}} entrada tiene una fecha, un número de páginas o una valoración que no se pudo leer.",
      unreadable_other:
        "{{count}} entradas tienen una fecha, un número de páginas o una valoración que no se pudo leer.",
    },
    hints: {
      repeated: "El mismo libro que en la línea {{line}} del archivo",
      dates: "No se pudo leer la fecha",
      pages: "No se pudo leer el número de páginas",
      rating: "No se pudo leer la valoración",
    },
    columns: {
      book: "Libro",
      match: "Coincidencia",
      action: "Acción",
    },
    actions: {
      match: "Asignar a “{{title}}”",
      create: "Añadir libro (no lo tengo)",
      skip: "Omitir",
    },
    actionLabel: "Qué hacer con {{title}}",
    start_one: "Importar {{count}} entrada",
    start_other: "Importar {{count}} entradas",
    nothingChosen: "Nada elegido para importar",
    importing: "Importando historial de lectura…",
    discard: "Empezar de nuevo",
    doneSummary:
      "Entradas de lectura importadas: {{readings}} (libros nuevos: {{books}}; omitidas: {{skipped}}).",
    toReading: "Ir a Lectura",
    toStatistics: "Ver estadísticas",
  },
} satisfies Translation<"imports">;
