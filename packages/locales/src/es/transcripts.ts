import type { Translation } from "../types.ts";

export default {
  menu: "Transcripción…",
  title: "Transcripción",
  intro:
    "Con una transcripción puedes buscar una frase en este audiolibro y escuchar desde ahí.",
  format:
    "Sube un archivo WebVTT (.vtt), como los que generan whisper.cpp y la mayoría de las herramientas: uno para todo el audiolibro o uno para cada uno de sus archivos.",
  upload: "Subir una transcripción",
  uploadAnother: "Subir otra",
  added_one: "Añadida el {{date}} · {{formatted}} línea",
  added_other: "Añadida el {{date}} · {{formatted}} líneas",
  noCopy:
    "Solo está en la base de datos de Hootshelf: junto al audio, otro archivo ya tiene el nombre que necesita, o no se puede escribir en la carpeta.",
  download: "Descargar (VTT)",
  remove: "Quitar",
  removeTitle: "¿Quitar la transcripción?",
  removeText:
    "Ya nadie podrá buscar una frase en este audiolibro. El audiolibro se conserva.",
  chosen: "¿Es correcto?",
  wholeBook: "Audiolibro completo",
  lines_one: "{{formatted}} línea",
  lines_other: "{{formatted}} líneas",
  noLines: "sin líneas",
  replaces: "Esto reemplaza la transcripción actual.",
  save: "Guardar la transcripción",
  chooseOthers: "Elegir otros archivos",
  saved: "Transcripción guardada",
  refused: {
    unknownLength:
      "Hootshelf no pudo leer cuánto dura “{{track}}”, así que los tiempos posteriores serían erróneos. Este audiolibro no puede tener transcripción.",
    wrongNumber_one:
      "Este audiolibro tiene un archivo y has elegido {{files}}. Elige una sola transcripción.",
    wrongNumber_other:
      "Este audiolibro tiene {{formatted}} archivos y has elegido {{files}}. Elige una transcripción para todo o una para cada archivo.",
    notWebVtt: "“{{file}}” no es un archivo WebVTT.",
    noLines: "“{{file}}” no tiene líneas.",
    afterEnd:
      "“{{file}}” tiene una línea en {{start}}, pero su audio termina en {{end}}. ¿Es de otro audiolibro?",
    replaced:
      "Este audiolibro se ha reemplazado mientras tanto. Cierra esta ventana e inténtalo de nuevo.",
    tooLarge: "Estos archivos son demasiado grandes.",
  },
  replaceAudiobook:
    "Si tiene una transcripción, también se quita, salvo que los archivos nuevos traigan una.",
  search: "Buscar en el audiolibro",
  searchField: "Una frase que recuerdes",
  searchAll: "Buscar en audiolibros",
  inAudiobooks: "En audiolibros",
  showAll: "Mostrar todo",
  nothing: "No se encontró ninguna frase.",
  typeMore: "Escribe al menos tres letras.",
  tooMany:
    "Estos son los primeros {{formatted}}. Añade una palabra para ver menos.",
  playFrom: "Reproducir desde {{time}}",
} satisfies Translation<"transcripts">;
