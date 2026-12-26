import type { Translation } from "../types.ts";

export default {
  download: "Descargar",
  remove: "Quitar de este dispositivo",
  share: "Compartir…",
  openWith: "Abrir con…",
  fileMenu: "Opciones del archivo {{format}}",
  downloaded: "Descargado",
  notDownloaded: "No está en este dispositivo",
  downloadLabel: "Descargar el archivo {{format}}",
  notification: "Descargando “{{title}}”",
  notificationUntitled: "Descargando un libro",
  progress: "Descargando… {{percent}}\u00a0%",
  title: "Descargas",
  intro:
    "E-books y audiolibros guardados en este dispositivo para leerlos o escucharlos sin conexión. El archivo de cada libro que estás leyendo se descarga solo.",
  mobileData: "Descargar con datos móviles",
  mobileDataHint:
    "Si no, los libros que estás leyendo solo se descargan por Wi‑Fi. Las descargas que inicias tú usan cualquier conexión, igual que escuchar un audiolibro que no está en este dispositivo.",
  files: "En este dispositivo",
  empty: "No hay e-books ni audiolibros descargados en este dispositivo.",
  total: "{{size}} en total",
  removeOne: "Quitar",
  removeOneLabel: "Quitar la descarga de {{title}}",
  removeAll: "Quitar todas",
  removeAllTitle: "¿Quitar todas las descargas?",
  removeAllText:
    "Los archivos se eliminan de este dispositivo y siguen en la biblioteca. Los libros que estás leyendo no vuelven a descargarse solos.",
  removeAllSubmit: "Quitar descargas",
} satisfies Translation<"downloads">;
