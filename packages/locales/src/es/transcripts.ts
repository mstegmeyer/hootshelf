import type { Translation } from "../types.ts";

export default {
  add: "Añadir una transcripción",
  manage: "Gestionar la transcripción",
  title: "Transcripción",
  intro:
    "Con una transcripción puedes buscar una frase en este audiolibro, escuchar desde ahí y seguir el texto mientras escuchas.",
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
    "Ya nadie podrá buscar una frase en este audiolibro ni seguir el texto. El audiolibro se conserva.",
  chosen: "¿Es correcto?",
  wholeBook: "Audiolibro completo",
  lines_one: "{{formatted}} línea",
  lines_other: "{{formatted}} líneas",
  noLines: "sin líneas",
  replaces: "Esto reemplaza la transcripción actual.",
  save: "Guardar la transcripción",
  chooseOthers: "Elegir otros archivos",
  saved: "Transcripción guardada",
  done: "Listo",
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
  outdatedTitle: "Este audiolibro se ha reemplazado",
  outdatedText:
    "Este dispositivo todavía tiene el antiguo. El nuevo se descarga solo por Wi‑Fi cuando el reproductor está cerrado. Después podrás reproducir esta frase.",
  readAlong: {
    action: "Transcripción",
    close: "Cerrar la transcripción",
    back: "Volver a la línea actual",
    end: "Transcrito hasta aquí",
  },
  transcribe: {
    action: "Transcribir en este navegador",
    continue: "Continuar (hecho: {{done}} de {{total}})",
    language: "Idioma hablado",
    chooseLanguage: "Elige un idioma",
    model: {
      label: "Modelo de voz",
      best: {
        title: "Mejor calidad",
        text: "Comete menos errores, pero tarda más y necesita más memoria.",
      },
      small: {
        title: "Pequeño",
        text: "Más rápido y con menos memoria, pero entiende mal más palabras.",
      },
      maker: "Creado por {{name}}",
      converter: "Versión para navegador de {{name}}",
    },
    energy:
      "Esto consume mucha energía y el dispositivo puede calentarse mucho. Déjalo enchufado.",
    firstTime:
      "La primera vez se descargan {{size}} de Hugging Face y el modelo se guarda en este navegador. El audio no sale de tu hogar.",
    mobileData: "Mejor sin usar datos móviles.",
    loadingModel: "Cargando el modelo de voz : {{loaded}} de {{total}}",
    running: "Transcribiendo",
    progress: "{{done}} de {{total}}",
    left: "tiempo restante : unos {{time}}",
    keepOpen:
      "Deja esta pestaña abierta y el ordenador encendido, sin suspenderse. Puedes seguir usando Hootshelf.",
    keepVisible:
      "Deja esta pestaña visible y el ordenador encendido, sin suspenderse: Safari se pausa poco después de que la pestaña quede oculta o tapada. Puedes seguir usando Hootshelf.",
    keepInFront:
      "Deja esta página abierta y en primer plano, con la pantalla encendida.",
    stop: "Detener",
    waiting:
      "Este audiolibro es el siguiente en la cola, después de “{{title}}”.",
    leaveLine: "Quitar de la cola",
    offline:
      "Sin conexión con el servidor. Las líneas se guardan y se envían más tarde.",
    shell: "Transcribiendo “{{title}}”",
    shellMore_one: "{{formatted}} más en cola",
    shellMore_other: "{{formatted}} más en cola",
    done: "“{{title}}” ya está transcrito",
    failed: "La transcripción de “{{title}}” se ha interrumpido",
    upTo: "Transcrito hasta {{time}}. Ya puedes buscar en esta parte.",
    made_one:
      "Creada en el navegador el {{date}} con {{model}} · {{formatted}} línea",
    made_other:
      "Creada en el navegador el {{date}} con {{model}} · {{formatted}} líneas",
    again: "Transcribir de nuevo",
    startOver: "Empezar de nuevo",
    otherDevice:
      "Esta transcripción se empezó con {{model}}, que no funciona aquí. Continúala en un ordenador o empieza de nuevo aquí. Eso reemplaza lo que ya está hecho.",
    modelGone:
      "Esta transcripción se empezó con {{model}}, que Hootshelf ya no ofrece. Solo puedes empezar de nuevo. Eso reemplaza lo que ya está hecho.",
    cannot: {
      noHttps: "La transcripción necesita una conexión HTTPS.",
      howHttps: "Cómo configurarla",
      noGraphics:
        "Este navegador o el chip gráfico de este dispositivo no puede ejecutar el modelo de voz. Prueba con una versión actual de Chrome, Safari o Firefox.",
      language:
        "El modelo de voz no conoce el idioma de este audiolibro ({{language}}).",
    },
    ended: {
      movedOn:
        "Esta transcripción se ha modificado en otro sitio, así que aquí se ha detenido.",
      noModel:
        "No se pudo cargar el modelo de voz. Comprueba la conexión a internet e inténtalo de nuevo.",
      unreadable:
        "Este navegador no puede leer los archivos de este audiolibro.",
      broken:
        "La transcripción se ha detenido por un error. Lo que ya estaba hecho se ha guardado.",
    },
  },
} satisfies Translation<"transcripts">;
