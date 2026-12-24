import type { Translation } from "../types.ts";

export default {
  share: "Compartir lista de deseos",
  heading: "Lista de deseos de {{name}}",
  dialog: {
    lead: "Cualquier persona con el enlace ve tu lista de deseos sin iniciar sesión: portadas, títulos, autores, tu nombre y un enlace para comprar cada libro.",
    leadNoBuy:
      "Cualquier persona con el enlace ve tu lista de deseos sin iniciar sesión: portadas, títulos, autores y tu nombre.",
    surprise:
      "Con él, otras personas pueden reservar un libro para que nadie lo compre dos veces. A ti no se te muestra cuál. Por eso, no abras el enlace: tu navegador podría mostrar lo que está reservado.",
    reachCopy:
      "Desde fuera de tu casa, el enlace solo se puede abrir si se puede acceder a tu Hootshelf desde internet. Si no, copia la lista como texto.",
    reachSend:
      "Desde fuera de tu casa, el enlace solo se puede abrir si se puede acceder a tu Hootshelf desde internet. Si no, envía la lista como texto.",
    homeOnly:
      "Parece que esta dirección solo funciona en casa. No se puede abrir desde fuera de tu red.",
    linkLabel: "Enlace a tu lista de deseos",
    create: "Crear enlace",
    createFailed: "No se pudo crear el enlace. Inténtalo de nuevo.",
    copyLink: "Copiar enlace",
    copyText: "Copiar como texto",
    sendLink: "Enviar enlace",
    sendText: "Enviar como texto",
    message: "Mi lista de deseos: {{url}}",
    linkCopied: "Enlace copiado",
    textCopied: "Lista de deseos copiada",
    linkNotCopied:
      "No se pudo copiar el enlace. Está seleccionado para que lo copies tú.",
    textNotCopied:
      "No se pudo copiar la lista. Está seleccionada para que la copies tú.",
    notLoaded: "No se pudo cargar el enlace.",
    offline:
      "No tienes conexión. Conéctate al servidor para ver o cambiar el enlace.",
    switchedOff: "Enlace desactivado",
    linksOff:
      "Aquí los enlaces a listas de deseos están desactivados. Puedes seguir enviando tu lista como texto, y tu hogar la ve en la página “Hogar”.",
  },
  newLink: {
    title: "¿Crear un enlace nuevo?",
    text: "El enlace anterior deja de funcionar para todas las personas a las que se lo enviaste. Los libros reservados siguen reservados.",
    action: "Crear un enlace nuevo",
  },
  switchOff: {
    title: "¿Desactivar el enlace?",
    text: "Ya nadie podrá abrir tu lista de deseos con él. En tu hogar, los libros reservados se siguen viendo como reservados.",
    action: "Desactivar enlace",
  },
  mark: {
    take: "Lo regalo yo",
    taken: "Reservado",
    mine: "Lo regalas tú",
    free: "Quitar la reserva",
    undo: "Deshacer",
    takeNamed: "Lo regalo yo: {{title}}",
    freeNamed: "Quitar la reserva: {{title}}",
    undoNamed: "Deshacer: {{title}}",
    buyNamed: "Comprar este libro: {{title}}",
    marked: "Listo. Las demás personas ven ahora este libro como reservado.",
    raced: "Otra persona acaba de reservar este libro.",
    notSaved: "No se guardó. Revisa tu conexión e inténtalo de nuevo.",
  },
  freeConfirm: {
    title: "¿Quitar la reserva de este libro?",
    text: "Puede que alguien ya haya comprado “{{title}}”. Quita la reserva solo si sabes que no es así.",
    keep: "Mantener la reserva",
  },
  page: {
    previewTitle: "Una lista de deseos",
    short: "Libros que a {{name}} le gustaría tener.",
    intro:
      "Libros que a {{name}} le gustaría tener. ¿Quieres regalar uno? Elige primero “Lo regalo yo” para que nadie más lo compre. Después, cómpralo donde quieras. {{name}} no ve qué libros eliges.",
    buyNote:
      "“Comprar este libro” abre una página web con enlaces a varias librerías. Quien desarrolla Hootshelf recibe una comisión por las compras en algunas de ellas.",
    own: "Esta es tu propia lista de deseos, tal como la ven otras personas. A ti no se te muestra lo que está reservado.",
    empty: "Ahora mismo no hay nada en la lista.",
    goneTitle: "Este enlace ya no funciona",
    goneText: "Pide uno nuevo a la persona que te lo envió.",
    failedTitle: "No se pudo cargar la lista de deseos",
    failedText: "Revisa tu conexión e inténtalo de nuevo.",
    tooMany: "Demasiados intentos. Espera un minuto e inténtalo de nuevo.",
  },
  household: {
    switchLabel: "Vista del hogar",
    activity: "Actividad",
    wishlists: "Listas de deseos",
    hint: "Reserva un libro que vayas a regalar para que nadie lo compre dos veces. Nadie ve las reservas de su propia lista.",
    count_one: "{{count}} libro",
    count_other: "{{count}} libros",
    empty: "Nadie más del hogar tiene libros en su lista de deseos.",
    notLoaded: "No se pudieron cargar las listas de deseos.",
    offline:
      "No tienes conexión. Conéctate al servidor para ver qué está reservado y para reservar un libro.",
  },
} satisfies Translation<"wishlist">;
