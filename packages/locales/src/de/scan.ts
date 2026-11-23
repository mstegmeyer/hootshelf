import type { Translation } from "../types.ts";

export default {
  title: "Bücher scannen",
  close: "Scanner schließen",
  torch: "Taschenlampe",
  hint: "Halte den Barcode auf der Rückseite in den Rahmen",
  notIsbn: "Dieser Barcode ist keine ISBN.",
  prompt: "Scanne den Barcode eines Buchs, um es hinzuzufügen.",
  invalid: "Dieser Barcode ist keine gültige ISBN.",
  enterByHand: "Von Hand eingeben",
  foundOn: "gefunden in: {{sources}}",
  addNext: "Hinzufügen und weiter scannen",
  notThis: "Nicht dieses Buch",
  typeIsbn: "ISBN eingeben",
  added_one: "{{count}} Buch in dieser Sitzung hinzugefügt",
  added_other: "{{count}} Bücher in dieser Sitzung hinzugefügt",
  done: "Fertig",
  denied:
    "Hootshelf darf die Kamera nicht verwenden. Um zu scannen, erlaube Hootshelf den Kamerazugriff in der Einstellungen-App von iOS.",
  unavailable: "Dieses Gerät hat keine Kamera zum Scannen.",
} satisfies Translation<"scan">;
