const scan = {
  title: "Scan books",
  close: "Close scanner",
  torch: "Torch",
  hint: "Hold the barcode on the back cover inside the frame",
  notIsbn: "This barcode is not an ISBN.",
  prompt: "Scan the barcode of a book to add it.",
  invalid: "This barcode is not a valid ISBN.",
  enterByHand: "Enter by hand",
  foundOn: "found on {{sources}}",
  addNext: "Add and scan next",
  notThis: "Not this book",
  withoutScanning: "Add without scanning",
  withoutScanningHint: "Search by title, enter by hand or upload an e-book",
  added_one: "{{count}} book added in this session",
  added_other: "{{count}} books added in this session",
  done: "Done",
  denied:
    "Hootshelf may not use the camera. To scan, allow camera access for Hootshelf in the iOS Settings app.",
  deniedAndroid:
    "Hootshelf may not use the camera. To scan, allow camera access for Hootshelf.",
  allowCamera: "Allow camera",
  unavailable: "This device has no camera to scan with.",
  openSettings: "Open Settings",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "This book is not known on this device. Choose where it goes: it waits on the To add list until the server can be reached.",
    keep: "Keep for later and scan next",
    kept: "ISBN {{isbn}} is on the To add list.",
  },
  toAdd: {
    title: "To add",
    count_one: "{{count}} book scanned offline",
    count_other: "{{count}} books scanned offline",
    waiting_one: "{{count}} book scanned offline waits to be added.",
    waiting_other: "{{count}} books scanned offline wait to be added.",
    show: "Show",
    intro:
      "These books were scanned while the server could not be reached. Confirm each one against what the catalogues know, or discard it.",
    empty: "Nothing left. Every book was added or discarded.",
    confirm: "Confirm",
    discard: "Discard",
    scannedToday: "Scanned today at {{time}}",
    scannedOn: "Scanned {{date}}",
    borrowedFrom: "Borrowed from {{name}} since {{date}}",
  },
};

export default scan;

declare module "../types.ts" {
  interface Namespaces {
    scan: typeof scan;
  }
}
