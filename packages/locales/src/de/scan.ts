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
  withoutScanning: "Ohne Scannen hinzufügen",
  withoutScanningHint: "Titel suchen, von Hand eingeben oder E-Book hochladen",
  added_one: "{{count}} Buch in dieser Sitzung hinzugefügt",
  added_other: "{{count}} Bücher in dieser Sitzung hinzugefügt",
  done: "Fertig",
  denied:
    "Hootshelf darf die Kamera nicht verwenden. Um zu scannen, erlaube Hootshelf den Kamerazugriff in der Einstellungen-App von iOS.",
  deniedAndroid:
    "Hootshelf darf die Kamera nicht verwenden. Um zu scannen, erlaube Hootshelf den Kamerazugriff.",
  allowCamera: "Kamera erlauben",
  unavailable: "Dieses Gerät hat keine Kamera zum Scannen.",
  openSettings: "Einstellungen öffnen",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "Dieses Buch ist auf diesem Gerät nicht bekannt. Wähle, wohin es kommt: Es wartet auf der Liste „Hinzuzufügen“, bis der Server erreichbar ist.",
    keep: "Für später merken und weiter scannen",
    kept: "ISBN {{isbn}} steht auf der Liste „Hinzuzufügen“.",
  },
  toAdd: {
    title: "Hinzuzufügen",
    count_one: "{{count}} Buch offline gescannt",
    count_other: "{{count}} Bücher offline gescannt",
    waiting_one:
      "{{count}} offline gescanntes Buch wartet darauf, hinzugefügt zu werden.",
    waiting_other:
      "{{count}} offline gescannte Bücher warten darauf, hinzugefügt zu werden.",
    show: "Anzeigen",
    intro:
      "Diese Bücher wurden gescannt, während der Server nicht erreichbar war. Bestätige jedes mit dem, was die Kataloge wissen, oder verwirf es.",
    empty: "Nichts mehr übrig. Jedes Buch wurde hinzugefügt oder verworfen.",
    confirm: "Bestätigen",
    discard: "Verwerfen",
    scannedToday: "Heute um {{time}} gescannt",
    scannedOn: "Gescannt am {{date}}",
    borrowedFrom: "Geliehen von {{name}} seit {{date}}",
  },
} satisfies Translation<"scan">;
