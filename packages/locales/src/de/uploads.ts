import type { Translation } from "../types.ts";

export default {
  progress: "{{percent}} % hochgeladen",
  file: "Datei {{number}} von {{count}}",
  cancel: "Abbrechen",
  continuing: "Ein früherer Upload wird fortgesetzt.",
  openBook: "Dieses Buch öffnen",
  incomplete: "Der Upload ist nicht vollständig.",
  beyondEnd:
    "Das Hörbuch ist kürzer als die schon erfasste Hörzeit. Entferne oder korrigiere diesen Fortschritt zuerst.",
  ebook: {
    stopped:
      "Der Upload wurde unterbrochen. Wähle dieselbe Datei noch einmal aus, um fortzufahren.",
    unsupported: "Nur EPUB- und PDF-Dateien können hinzugefügt werden.",
    unreadable:
      "Diese Datei konnte nicht gelesen werden. Sie ist möglicherweise beschädigt.",
    tooLarge: "Diese Datei ist zu groß.",
    duplicate: "Diese Datei ist schon in der Bibliothek.",
  },
  audiobook: {
    stopped:
      "Der Upload wurde unterbrochen. Wähle dieselben Dateien noch einmal aus, um fortzufahren.",
    unsupported: "Nur MP3-, M4A- und M4B-Dateien können hinzugefügt werden.",
    unreadable:
      "Eine Datei konnte nicht gelesen werden. Sie ist möglicherweise beschädigt.",
    tooLarge: "Eine Datei ist zu groß.",
    duplicate: "Dieses Hörbuch ist schon in der Bibliothek.",
  },
} satisfies Translation<"uploads">;
