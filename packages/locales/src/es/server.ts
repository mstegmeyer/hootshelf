import type { Translation } from "../types.ts";

export default {
  title: "Servidor",
  intro:
    "Actualiza la dirección si tu servidor cambió de host o de puerto. Para usar otro servidor, cierra sesión.",
  saved: "Se cambió la dirección del servidor.",
  expired: "Tu sesión ha expirado. Inicia sesión de nuevo.",
  differentServer: "Esta dirección pertenece a otro servidor o a otra cuenta.",
  needsSetup:
    "Esta dirección no pertenece a tu servidor actual, o tu sesión ha expirado. Cierra sesión para conectarte a otro servidor.",
} satisfies Translation<"server">;
