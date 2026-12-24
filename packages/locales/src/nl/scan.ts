import type { Translation } from "../types.ts";

export default {
  title: "Boeken scannen",
  close: "Scanner sluiten",
  torch: "Zaklamp",
  hint: "Houd de barcode op de achterkant binnen het kader",
  notIsbn: "Deze barcode is geen ISBN.",
  prompt: "Scan de barcode van een boek om het toe te voegen.",
  invalid: "Deze barcode is geen geldig ISBN.",
  enterByHand: "Zelf invullen",
  foundOn: "gevonden in {{sources}}",
  addNext: "Toevoegen en volgende scannen",
  notThis: "Niet dit boek",
  withoutScanning: "Toevoegen zonder scannen",
  withoutScanningHint: "Zoek op titel, vul zelf in of upload een e-book",
  added_one: "{{count}} boek toegevoegd in deze sessie",
  added_other: "{{count}} boeken toegevoegd in deze sessie",
  done: "Klaar",
  denied:
    "Hootshelf mag de camera niet gebruiken. Geef Hootshelf toegang tot de camera in de app Instellingen van iOS om te kunnen scannen.",
  deniedAndroid:
    "Hootshelf mag de camera niet gebruiken. Geef Hootshelf toegang tot de camera om te kunnen scannen.",
  allowCamera: "Camera toestaan",
  unavailable: "Dit apparaat heeft geen camera om mee te scannen.",
  openSettings: "Instellingen openen",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "Dit boek is op dit apparaat niet bekend. Kies waar het naartoe gaat: het wacht op de lijst “Toe te voegen” tot de server bereikbaar is.",
    keep: "Bewaren en volgende scannen",
    kept: "ISBN {{isbn}} staat op de lijst “Toe te voegen”.",
  },
  toAdd: {
    title: "Toe te voegen",
    count_one: "{{count}} boek offline gescand",
    count_other: "{{count}} boeken offline gescand",
    waiting_one: "{{count}} offline gescand boek moet nog worden toegevoegd.",
    waiting_other:
      "{{count}} offline gescande boeken moeten nog worden toegevoegd.",
    show: "Tonen",
    intro:
      "Deze boeken zijn gescand toen de server niet bereikbaar was. Vergelijk elk boek met wat de catalogi weten en bevestig het, of haal het van de lijst.",
    empty: "Niets meer over. Elk boek is toegevoegd of van de lijst gehaald.",
    confirm: "Bevestigen",
    discard: "Weghalen",
    scannedToday: "Vandaag om {{time}} gescand",
    scannedOn: "Gescand op {{date}}",
    borrowedFrom: "Geleend van {{name}} sinds {{date}}",
  },
} satisfies Translation<"scan">;
