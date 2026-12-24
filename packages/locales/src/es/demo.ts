import type { Translation } from "../types.ts";

export default {
  title: "Prueba la demo",
  intro:
    "Inicia sesión con una de estas cuentas. La contraseña de todas es {{password}}.",
  reset: "Esta demo se restablece cada 4 horas; tus cambios no se conservan.",
  hosting: {
    note: "¿Te gusta, pero no quieres mantener un servidor? Puede que más adelante haya una versión alojada.",
    link: "Unirse a la lista de espera",
    url: "https://hootshelf.com/#waitlist",
  },
  signInAs: "Entrar como {{name}}",
  roles: { admin: "Admin", member: "Miembro" },
  locked:
    "Las cuentas de la demo no se pueden cambiar. Añade una cuenta propia para probarlo.",
  full: "Ahora mismo no caben más archivos en la demo. Se restablece cada 4 horas.",
} satisfies Translation<"demo">;
