import type { Translation } from "../types.ts";

export default {
  title: "Escanear libros",
  close: "Cerrar el escáner",
  torch: "Linterna",
  hint: "Encuadra el código de barras de la contraportada",
  notIsbn: "Este código de barras no es un ISBN.",
  prompt: "Escanea el código de barras de un libro para añadirlo.",
  invalid: "Este código de barras no es un ISBN válido.",
  enterByHand: "Añadir a mano",
  foundOn: "encontrado en {{sources}}",
  addNext: "Añadir y escanear otro",
  notThis: "No es este libro",
  withoutScanning: "Añadir sin escanear",
  withoutScanningHint: "Busca por título, añade a mano o sube un e-book",
  added_one: "{{count}} libro añadido en esta sesión",
  added_other: "{{count}} libros añadidos en esta sesión",
  done: "Listo",
  denied:
    "Hootshelf no tiene acceso a la cámara. Para escanear, permítelo en los ajustes del sistema.",
  deniedAndroid:
    "Hootshelf no tiene acceso a la cámara. Para escanear, permite que Hootshelf la use.",
  allowCamera: "Permitir cámara",
  unavailable: "Este dispositivo no tiene cámara para escanear.",
  openSettings: "Abrir ajustes",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "Este dispositivo no conoce este libro. Elige adónde va: esperará en la lista “Por añadir” hasta que haya conexión con el servidor.",
    keep: "Guardar para después y escanear otro",
    kept: "El ISBN {{isbn}} está en la lista “Por añadir”.",
  },
  toAdd: {
    title: "Por añadir",
    count_one: "{{count}} libro escaneado sin conexión",
    count_other: "{{count}} libros escaneados sin conexión",
    waiting_one:
      "{{count}} libro escaneado sin conexión está pendiente de añadir.",
    waiting_other:
      "{{count}} libros escaneados sin conexión están pendientes de añadir.",
    show: "Mostrar",
    intro:
      "Estos libros se escanearon cuando no había conexión con el servidor. Confirma cada uno con lo que digan los catálogos o descártalo.",
    empty: "No queda nada. Todos los libros se añadieron o se descartaron.",
    confirm: "Confirmar",
    discard: "Descartar",
    scannedToday: "Escaneado hoy, {{time}}",
    scannedOn: "Escaneado el {{date}}",
    borrowedFrom: "Tomado prestado de {{name}} desde el {{date}}",
  },
} satisfies Translation<"scan">;
