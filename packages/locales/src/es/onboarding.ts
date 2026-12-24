import type { Translation } from "../types.ts";

export default {
  title: "Primeros pasos",
  intro: "Con unos pocos pasos, la biblioteca será útil para todo el hogar.",
  hide: "Ocultar",
  done: "Hecho",
  steps: {
    people: {
      title: "Añade a las personas con las que vives",
      text: "Cada una tendrá su propio acceso, su lista de lectura y sus estadísticas.",
    },
    places: {
      title: "Crea tus habitaciones y estantes",
      text: "Así cualquiera sabrá dónde está cada libro.",
    },
    books: {
      title: "Añade tus primeros libros",
      text: "Escribe un ISBN o busca por título.",
    },
    phone: {
      title: "Instala la app del teléfono para escanear códigos de barras",
      text: "La forma más rápida de añadir un estante entero.",
    },
  },
} satisfies Translation<"onboarding">;
