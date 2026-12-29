import type { Translation } from "../types.ts";

export default {
  title: "Ajustes",
  groups: {
    you: "Tú",
    household: "Hogar",
    about: "Acerca de Hootshelf",
  },
  pages: {
    account: {
      title: "Cuenta",
      description: "Nombre, idioma y contraseña",
    },
    apps: {
      title: "Apps y e-readers",
      description: "App para el teléfono, KOReader, OPDS, asistentes",
    },
    listening: {
      title: "Escucha",
      description: "Velocidad, botones de salto y pausas",
    },
    importExport: {
      title: "Importar y exportar",
      description: "Historial de lectura, archivos CSV",
    },
    users: {
      title: "Usuarios",
      description: "Quién puede iniciar sesión, enlaces a listas de deseos",
    },
    genres: {
      title: "Géneros",
      description: "Añadir, renombrar o eliminar",
    },
    catalogues: {
      title: "Catálogos de libros",
      description: "De dónde vienen los datos de los libros",
    },
    files: {
      title: "Archivos y carpetas",
      description: "Nombres de los libros guardados",
    },
    openSource: {
      title: "Software de código abierto",
      description: "De qué está hecho Hootshelf",
    },
  },
} satisfies Translation<"settings">;
