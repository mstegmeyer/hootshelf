import type { Translation } from "../types.ts";

export default {
  title: "Lectura",
  subtitle_one: "{{name}} · {{count}} libro terminado en {{year}}",
  subtitle_other: "{{name}} · {{count}} libros terminados en {{year}}",
  statuses: {
    want: "Por leer",
    reading: "Leyendo",
    read: "Leído",
    // The soft hyphen lets the word break in the narrow buttons on phones.
    abandoned: "Abando\u00adnado",
  },
  page: "Página {{page}}",
  pageOf: "Página {{page}} de {{total}}",
  timeOf: "{{time}} de {{total}}",
  percent: "{{percent}}\u00a0%",
  notInLibrary: "No está en la biblioteca",
  borrowedFrom: "Prestado por {{name}}",
  showAll: "Mostrar todo",
  showLess: "Mostrar menos",
  loadMore: "Cargar más",
  movedToast: {
    page: "“{{title}}” está en la página {{page}}",
    time: "“{{title}}” está en {{time}}",
  },
  finishedToast: {
    marked: "“{{title}}” marcado como leído",
    markedOnly: "“{{title}}” marcado como leído. {{reason}}",
    undo: "Deshacer",
    rate: "Valorar",
  },
  abandonedToast: {
    marked: "Has abandonado “{{title}}”",
  },
  notSavedToast: {
    message:
      "No se ha guardado para “{{title}}”: {{place}}. Una entrada de hoy está más avanzada.",
    openBook: "Abrir libro",
  },
  format: {
    question: "¿Cómo lo has leído?",
    readAs: "Formato de lectura",
  },
  review: {
    title: "Valoración, nota, formato y fechas",
    rating: "Tu valoración",
    stars: "{{rating}} de 5 estrellas",
    note: "Nota",
    noteAndDates: "Nota, formato y fechas",
    dateUnknown: "Fecha desconocida",
    visible:
      "Tu valoración y tu nota son visibles para todas las personas del hogar.",
  },
  book: {
    title: "Lectura",
    notSet: "Sin definir",
    status: "Estado de lectura",
    clear: "Quitar estado",
    cleared: "Estado quitado",
    statusOf: "Tu estado de “{{title}}”",
    more: "Más opciones para tu estado de lectura",
    wantSince: "En tu lista desde el {{date}}",
    updateProgress: "Actualizar progreso",
    started: "Empezado el {{date}}",
    startedUndated: "Fecha de inicio desconocida",
    finishedOn: "Terminado el {{date}}",
    finishedUndated: "Terminado, fecha desconocida",
    startedEndUnknown: "Empezado el {{date}}, fecha de fin desconocida",
    notFinished: "Aún sin terminar",
    notFinishedTitle: "¿Aún sin terminar?",
    notFinishedText:
      "Con esto se eliminan tu valoración, tu nota y la fecha de fin.",
    notFinishedDone: "De nuevo en “Leyendo”",
    stoppedOn: "Abandonado el {{date}}",
    sinceDay: "Desde el {{date}}",
    sinceToday: "Leyendo desde hoy",
    stoppedToday: "Dejado hoy. Sigue en tu diario y puedes retomarlo.",
    noProgress: "Todavía no hay progreso registrado",
    history_one: "Ya leído una vez",
    history_other: "Ya leído {{count}} veces",
    historyFinished: ", terminado en {{month}}",
  },
  buy: {
    link: "Comprar este libro",
    note: "Abre una página web con enlaces a varias librerías. Quien desarrolla Hootshelf recibe una comisión por las compras en algunas de ellas.",
    url: "https://hootshelf.com/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Hogar",
    readOn: "Leído, terminado en {{month}}",
    readingSince: "Leyendo desde el {{date}}",
    readingNow: "Leyendo ahora",
    empty: "Todavía no hay actividad de lectura en el hogar.",
    showMore: "Mostrar más",
    activity: {
      started: "{{name}} empezó <1>{{title}}</1>",
      finished: "{{name}} terminó <1>{{title}}</1>",
      abandoned: "{{name}} abandonó <1>{{title}}</1>",
      added: "{{name}} añadió <1>{{title}}</1>",
      addedTwo: "{{name}} añadió <1>{{first}}</1> y también <2>{{second}}</2>",
      addedMany_one:
        "{{name}} añadió <1>{{first}}</1>, <2>{{second}}</2> y {{count}} libro más",
      addedMany_other:
        "{{name}} añadió <1>{{first}}</1>, <2>{{second}}</2> y {{count}} libros más",
      ownStarted: "Empezaste <1>{{title}}</1>",
      ownFinished: "Terminaste <1>{{title}}</1>",
      ownAbandoned: "Abandonaste <1>{{title}}</1>",
      ownAdded: "Añadiste <1>{{title}}</1>",
      ownAddedTwo: "Añadiste <1>{{first}}</1> y también <2>{{second}}</2>",
      ownAddedMany_one:
        "Añadiste <1>{{first}}</1>, <2>{{second}}</2> y {{count}} libro más",
      ownAddedMany_other:
        "Añadiste <1>{{first}}</1>, <2>{{second}}</2> y {{count}} libros más",
    },
  },
  progress: {
    title: "Actualizar progreso",
    page: "Voy por la página",
    of: "de {{total}}",
    totalPages: "Total de páginas",
    totalPagesHint:
      "El libro todavía no tiene número de páginas; se guardará en sus detalles.",
    percent: "{{percent}}\u00a0%",
    unit: "Registrar como",
    unitPage: "Página",
    unitTime: "Tiempo",
    time: "Voy por",
    sinceTime: "{{amount}} desde la última vez",
    since_one: "{{count}} página desde la última vez",
    since_other: "{{count}} páginas desde la última vez",
    beyondLastPage_one:
      "Este libro tiene {{count}} página. Si tu edición tiene más, cambia el número de páginas en “Editar detalles”.",
    beyondLastPage_other:
      "Este libro tiene {{count}} páginas. Si tu edición tiene más, cambia el número de páginas en “Editar detalles”.",
    date: "Leído el",
    finished: "Terminé el libro",
    outranked:
      "{{place}} ({{date}}) sigue siendo tu progreso, porque es posterior o está más avanzado. Quita esa entrada abajo para registrar menos.",
    entries: "Registrado hasta ahora",
    entriesHint: "Quita la entrada equivocada y registra la correcta.",
    entryCount_one: "{{count}} entrada",
    entryCount_other: "{{count}} entradas",
    removeEntry: "Quitar {{place}} ({{date}})",
    entryRemoved: "Entrada quitada: {{place}}",
  },
  finishDate: {
    date: "Terminado el",
  },
  refused: {
    notReading: "Ya no estás leyendo este libro.",
    beyondLastPage_one:
      "El libro solo tiene {{count}} página. Si tu edición tiene más, cambia el número de páginas en “Editar detalles”.",
    beyondLastPage_other:
      "El libro solo tiene {{count}} páginas. Si tu edición tiene más, cambia el número de páginas en “Editar detalles”.",
    finished: "Un libro terminado no se puede abandonar.",
    beyondEnd: "El audiolibro solo dura {{total}}.",
    invalid: "Revisa los números de página.",
    notFinished: "El libro ya no está marcado como leído.",
    endsBeforeStart:
      "La fecha de fin no puede ser anterior a la fecha de inicio.",
  },
  tabs: {
    label: "Listas de lectura",
    reading: "Leyendo",
    want: "Por leer",
    finished: "Terminados",
    // See statuses.abandoned.
    abandoned: "Abando\u00adnados",
  },
  current: {
    title: "Leyendo ahora",
  },
  want: {
    title: "Por leer",
    borrowed: "Tomado prestado",
    empty: "No tienes a mano ningún libro de tu lista.",
    menu: "Opciones de {{title}}",
  },
  wishlist: {
    title: "Lista de deseos",
    empty: "Tu lista de deseos está vacía.",
  },
  finished: {
    title: "Terminados",
    undated: "Sin fecha",
    inLibrary: "En la biblioteca",
    empty: "Ningún libro terminado en {{year}}.",
  },
  abandoned: {
    title: "Abandonados",
    stopped: "Abandonado",
    pickUp: "Retomar",
  },
  changeEntry: "Cambiar tu entrada",
} satisfies Translation<"reading">;
