import type { Translation } from "../types.ts";

export default {
  title: "Server",
  intro:
    "Aggiorna l’indirizzo se il server è passato a un altro host o a un’altra porta. Per usare un server diverso, esci dall’account.",
  saved: "L’indirizzo del server è stato modificato.",
  expired: "La sessione è scaduta. Accedi di nuovo.",
  differentServer:
    "Questo indirizzo appartiene a un altro server o a un altro account.",
  needsSetup:
    "Questo indirizzo non appartiene al tuo server attuale, oppure la sessione è scaduta. Esci per connetterti a un altro server.",
} satisfies Translation<"server">;
