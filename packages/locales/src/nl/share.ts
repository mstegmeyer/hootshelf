import type { Translation } from "../types.ts";

export default {
  title: "Gedeeld boek toevoegen",
  checkingLink: "Link controleren…",
  isbnNotFound: "Geen van de catalogi kent ISBN {{isbn}}.",
  nothingUsable: "In wat je hebt gedeeld, is geen boek of link gevonden.",
  offlineNoIsbn:
    "Deze link bevat geen ISBN. Maak verbinding met de server om het boek op te zoeken, of deel de link opnieuw zodra je weer online bent.",
  offlineKeep: "Bewaren voor later",
} satisfies Translation<"share">;
