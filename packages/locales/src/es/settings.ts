import type { Translation } from "../types.ts";

export default {
  title: "Ajustes",
  groups: {
    you: "Tú",
    household: "Hogar",
  },
  pages: {
    account: {
      title: "Cuenta",
      description: "Nombre, idioma y contraseña",
    },
    apps: {
      title: "Apps y e-readers",
      description: "App para el teléfono, KOReader, OPDS",
    },
    importExport: {
      title: "Importar y exportar",
      description: "Historial de lectura, archivos CSV",
    },
    users: {
      title: "Usuarios",
      description: "Quién puede iniciar sesión",
    },
    sharing: {
      title: "Compartir",
      description: "Enlaces a listas de deseos",
    },
    genres: {
      title: "Géneros",
      description: "Añadir, renombrar o eliminar",
    },
    catalogues: {
      title: "Catálogos de libros",
      description: "De dónde vienen los datos de los libros",
    },
    importEbooks: {
      title: "Importar e-books",
      description: "Desde la carpeta de importación",
    },
  },
  sharing: {
    subtitle: "Lo que pueden abrir las personas sin cuenta",
    demoNotice: "En la demo no se pueden cambiar los ajustes para compartir.",
    wishlists: "Enlaces a listas de deseos",
    wishlistsLabel:
      "Permitir que las personas sin cuenta abran listas de deseos",
    wishlistsNote:
      "Así, cualquier persona del hogar puede enviar un enlace a su lista de deseos. Para ello, el servidor debe ser accesible desde fuera de casa.",
    wishlistsOff:
      "Mientras esté desactivado, los enlaces ya enviados no funcionan y “Compartir lista de deseos” ofrece la lista como texto. Al activarlo de nuevo, esos mismos enlaces vuelven a funcionar. Dentro del hogar, las listas de deseos siempre son visibles.",
  },
} satisfies Translation<"settings">;
