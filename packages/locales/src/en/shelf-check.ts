const shelfCheck = {
  menu: "Check books…",
  continue: "Continue check",
  open: "Check: {{found}} of {{total}}",
  title: "Check {{name}}",
  expected_one: "{{count}} book should be here",
  expected_other: "{{count}} books should be here",
  expectedNone: "No book is recorded here yet",
  drawing:
    "Scan the barcode of every book standing here. The list then shows which books were not scanned and which belong elsewhere.",
  inside: "Include places inside",
  start: "Start scanning",
  noBarcode: "No barcode? Tick the book in the list.",
  list: "Show list",
  progress: "{{found}} of {{total}}",
  belongsHere: "Belongs here",
  elsewhere: "Belongs elsewhere",
  elsewhereCount_one: "{{count}} belongs elsewhere",
  elsewhereCount_other: "{{count}} belong elsewhere",
  unknown: "Not in the library",
  unknownCount_one: "{{count}} not in the library",
  unknownCount_other: "{{count}} not in the library",
  noCopy: "No copy recorded",
  again: "Already scanned",
  copies: "Copy {{number}} of {{count}}",
  missing: "Not scanned",
  lent: "Lent out",
  here: "Here",
  tick: "{{title}} is here",
  clearPlace: "Set to “No location”",
  moveHere: "Move here",
  moveHereNamed: "Move {{title}} here",
  moveAll: "Move all here",
  where: "Where does it stand?",
  whereAll: "Where do they stand?",
  moved: "Now: {{place}}",
  onToAdd: "On the To add list",
  undo: "Undo",
  undoAll: "Undo all",
  isThis: "It is this one",
  addAnyway: "Add anyway",
  allHere: "Everything is here",
  keepScanning: "Keep scanning",
  finish: "Finish",
  finishTitle: "Finish the check?",
  finishText_one:
    "{{count}} difference is still open. The scans will be deleted.",
  finishText_other:
    "{{count}} differences are still open. The scans will be deleted.",
};

export default shelfCheck;

declare module "../types.ts" {
  interface Namespaces {
    "shelf-check": typeof shelfCheck;
  }
}
