import type { Translation } from "../types.ts";

export default {
  title: "Server",
  intro:
    "Pas het adres aan als je server naar een andere host of poort is verhuisd. Log uit om een andere server te gebruiken.",
  saved: "Het serveradres is gewijzigd.",
  expired: "Je sessie is verlopen. Log opnieuw in.",
  differentServer:
    "Dit adres hoort bij een andere server of een ander account.",
  needsSetup:
    "Dit adres hoort niet bij je huidige server, of je sessie is verlopen. Log uit om verbinding te maken met een andere server.",
} satisfies Translation<"server">;
