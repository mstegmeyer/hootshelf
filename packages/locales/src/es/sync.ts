import type { Translation } from "../types.ts";

export default {
  status: {
    offline: "Sin conexión",
    refreshedToday: "Última actualización: hoy, {{time}}",
    refreshedOn: "Última actualización: {{date}}",
    tryAgain: "Reintentar",
    trying: "Reintentando…",
    changeServer: "Cambiar la dirección del servidor",
    changeServerHint: "Si tu servidor tiene una dirección nueva",
    waiting_one: "{{count}} cambio pendiente de enviar",
    waiting_other: "{{count}} cambios pendientes de enviar",
    notSent: "Sin enviar",
    notSentCount_one: "{{count}} cambio rechazado por el servidor",
    notSentCount_other: "{{count}} cambios rechazados por el servidor",
    stuck: "Envío atascado",
    stuckCount_one: "El servidor falla una y otra vez con {{count}} cambio",
    stuckCount_other: "El servidor falla una y otra vez con {{count}} cambios",
    updateApp: "Actualiza la app",
    updateAppHint:
      "El servidor necesita una app más reciente para sincronizar.",
    updateServer: "Actualiza el servidor",
    updateServerHint:
      "Esta app necesita un servidor más reciente para sincronizar.",
  },
  notDeletedBoth: "{{first}}, {{second}}: no se pudieron eliminar. {{reason}}",
  notDeletedMany: "{{number}} eliminaciones han fallado. {{reason}}",
  notSent: {
    title: "Sin enviar",
    intro:
      "El servidor rechazó estos cambios. Se quedan aquí hasta que los descartes.",
    empty: "No queda nada. Todos los cambios se enviaron o se descartaron.",
    stuck: {
      title: "Envío atascado",
      intro:
        "El servidor falló varias veces con estos cambios. Los cambios posteriores esperan hasta que estos se envíen o los descartes.",
      reason: "El servidor falló {{count}} veces seguidas ({{code}}).",
    },
    refusedTitle: "Rechazados",
    done: "Listo",
    discard: "Descartar",
    discardTitle: "¿Descartar este cambio?",
    discardMessage: "{{change}}\n\nNo se enviará y no se podrá recuperar.",
    tryAgain: "Reintentar",
    madeToday: "Hecho hoy, {{time}}",
    madeOn: "Hecho el {{date}}",
    attempts: {
      want: "Marcado como “Por leer” el {{date}}",
      reading: "Lectura empezada el {{date}}",
      abandoned: "Abandonado el {{date}}",
      progress: "Página {{page}} alcanzada el {{date}}",
      finish: "Terminado el {{date}}",
      finishUndated: "Terminado, fecha desconocida",
      reopen: "Marca de leído quitada",
      review: "Valoración y nota",
      lend: "Prestado a {{name}} el {{date}}",
      return: "Préstamo con {{name}} marcado como devuelto el {{date}}",
      editLoan: "Préstamo con {{name}} editado",
      pageCount: "Número de páginas cambiado a {{count}}",
      remove: "Quitado de la biblioteca",
      removeWith_one: "Quitado de la biblioteca junto con {{count}} libro más",
      removeWith_other:
        "Quitado de la biblioteca junto con {{count}} libros más",
      setGoal: "Objetivo de lectura para {{year}} fijado",
      removeGoal: "Objetivo de lectura para {{year}} quitado",
      removeProgress: "Entrada del {{date}} quitada: {{place}}",
      moveCopy: "Movido a {{place}}",
      clearPlace: "Dejado “Sin ubicación”",
      wantPlace: "Movido en la lista “Por leer”",
    },
    reasons: {
      copy_lent: "Mientras tanto, otra persona prestó este ejemplar.",
      due_before_start: "La fecha límite es anterior al inicio del préstamo.",
      removeLent_one:
        "Un ejemplar de este libro está prestado. Se podrá quitar cuando se devuelva.",
      removeLent_other:
        "Un ejemplar de uno de estos libros está prestado. Se podrán quitar cuando se devuelva.",
      demo_locked: "Las cuentas de la demo no se pueden cambiar.",
      depends_on_refused: "Dependía de un cambio que no se envió.",
      reading_changed:
        "Tu estado de lectura de este libro cambió mientras tanto, en otro dispositivo o por un cambio que no se envió.",
      notFound: {
        book: "El libro ya no está en la biblioteca.",
        copy: "Este ejemplar ya no está en la biblioteca.",
        loan: "Este préstamo ya no existe o nunca llegó al servidor.",
      },
      conflict: "Ya no encaja con lo que tiene el servidor.",
      badRequest: {
        pages: "Ahora el libro tiene menos páginas.",
        pageCount:
          "Alguien registró una página posterior a este número de páginas.",
        person: "Mientras tanto se eliminó a esta persona.",
        returnDate: "Ahora el préstamo empieza después de esta fecha.",
        place: "Mientras tanto se eliminó esta ubicación.",
        other: "El servidor no aceptó los datos.",
      },
      other: "El servidor no lo aceptó ({{code}}).",
    },
  },
  signOut: {
    title: "¿Cerrar la sesión de {{name}}?",
    message:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados. La biblioteca se descargará de nuevo cuando inicies sesión.",
    messageUnsent_one:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados, junto con {{count}} cambio que no se ha enviado. Se perderá.",
    messageUnsent_other:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados, junto con {{count}} cambios que no se han enviado. Se perderán.",
    messageToAdd_one:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados, junto con {{count}} libro de la lista “Por añadir”. Se perderá.",
    messageToAdd_other:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados, junto con {{count}} libros de la lista “Por añadir”. Se perderán.",
    messageUnsentAndToAdd:
      "Esto quita de este dispositivo la biblioteca y los e-books descargados, junto con los cambios que no se han enviado ({{changes}}) y los libros de la lista “Por añadir” ({{toAdd}}). Se perderán.",
    checks_one: "También se borrará la revisión abierta.",
    checks_other: "También se borrarán las revisiones abiertas.",
  },
  expired: "Tu sesión ha expirado.",
  waitingMark: "Pendiente de enviar",
  loading: "Cargando tu biblioteca…",
  notLoaded:
    "No se pudo cargar tu biblioteca. Hootshelf no puede conectar con el servidor en {{address}}.",
  tryAgain: "Reintentar",
  needsServer: "Necesita conexión con el servidor.",
} satisfies Translation<"sync">;
