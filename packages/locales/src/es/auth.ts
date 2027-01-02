import type { Translation } from "../types.ts";

export default {
  setup: {
    title: "Configura tu biblioteca",
    intro:
      "Crea la cuenta de administración. Después podrás añadir a las demás personas del hogar.",
    submit: "Crear cuenta",
    firstBook: "Te damos la bienvenida, {{name}}. ¿Cuál es tu primer libro?",
    later: "Más tarde",
    openLibrary: "Abrir la biblioteca",
  },
  login: {
    title: "Iniciar sesión",
    intro: "Inicia sesión en la biblioteca de tu hogar.",
    submit: "Iniciar sesión",
    invalid: "El correo o la contraseña no son correctos.",
    forgot:
      "¿Olvidaste tu contraseña? Pide a la persona que administra esta biblioteca que la restablezca.",
  },
} satisfies Translation<"auth">;
