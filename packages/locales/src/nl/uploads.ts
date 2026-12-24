import type { Translation } from "../types.ts";

export default {
  progress: "{{percent}}% geüpload",
  file: "Bestand {{number}} van {{count}}",
  cancel: "Annuleren",
  continuing: "Een eerdere upload wordt hervat.",
  openBook: "Dat boek openen",
  incomplete: "De upload is niet volledig.",
  beyondEnd:
    "Het luisterboek is korter dan de luistertijd die al is ingevoerd. Verwijder of corrigeer die voortgang eerst.",
  ebook: {
    stopped:
      "De upload is onderbroken. Kies hetzelfde bestand opnieuw om verder te gaan.",
    unsupported: "Je kunt alleen epub- en pdf-bestanden toevoegen.",
    unreadable:
      "Dit bestand kon niet worden gelezen. Misschien is het beschadigd.",
    tooLarge: "Dit bestand is te groot.",
    duplicate: "Dit bestand staat al in de bibliotheek.",
  },
  audiobook: {
    stopped:
      "De upload is onderbroken. Kies dezelfde bestanden opnieuw om verder te gaan.",
    unsupported: "Je kunt alleen mp3-, m4a- en m4b-bestanden toevoegen.",
    unreadable:
      "Een bestand kon niet worden gelezen. Misschien is het beschadigd.",
    tooLarge: "Een bestand is te groot.",
    duplicate: "Dit luisterboek staat al in de bibliotheek.",
  },
} satisfies Translation<"uploads">;
