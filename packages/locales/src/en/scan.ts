const scan = {
  title: "Scan books",
  close: "Close scanner",
  torch: "Torch",
  hint: "Hold the barcode on the back cover inside the frame",
  notIsbn: "This barcode is not an ISBN.",
  enterByHand: "Enter by hand",
  withoutScanning: "Add without scanning",
  done: "Done",
  denied:
    "Hootshelf may not use the camera. To scan, allow camera access for Hootshelf in the iOS Settings app.",
  deniedAndroid:
    "Hootshelf may not use the camera. To scan, allow camera access for Hootshelf.",
  allowCamera: "Allow camera",
  unavailable: "This device has no camera to scan with.",
  openSettings: "Open Settings",
  pile: {
    places: "Different places",
    oneMoreEach: "One more copy of each",
    add_one: "Add {{count}} book",
    add_other: "Add {{count}} books",
    yoursMany_one: "{{count}} book is yours already",
    yoursMany_other: "{{count}} books are yours already",
    hold: "Hold a barcode in the frame",
    lands: "Each book lands on the stack",
    next: "{{author}}. Hold up the next one.",
    nextNobody: "Hold up the next one.",
    looking: "Looking it up",
    onStack: "It is on the stack already",
    yours: "{{title}} is yours already",
    notAgain: "{{standing}}. Not added again.",
    oneMore: "One more copy",
    off: "{{title}} is off the stack",
    takeOff: "Take off the stack",
    waits: "Your server is out of reach. The stack waits on this phone.",
    label: "The stack",
    put_one: "Put {{count}} on the shelf",
    put_other: "Put {{count}} on the shelf",
    borrowed_one: "Add {{count}} as borrowed from {{person}}",
    borrowed_other: "Add {{count}} as borrowed from {{person}}",
    borrowedNobody_one: "Add {{count}} as borrowed",
    borrowedNobody_other: "Add {{count}} as borrowed",
    wish_one: "Put {{count}} on the wishlist",
    wish_other: "Put {{count}} on the wishlist",
    keep_one: "Keep {{count}} for later",
    keep_other: "Keep {{count}} for later",
    retry_one: "Try {{count}} again",
    retry_other: "Try {{count}} again",
    on_one: "{{count}} book on {{place}}",
    on_other: "{{count}} books on {{place}}",
    added_one: "{{count}} book added",
    added_other: "{{count}} books added",
    lent_one: "{{count}} book borrowed from {{person}}",
    lent_other: "{{count}} books borrowed from {{person}}",
    wished_one: "{{count}} book on the wishlist",
    wished_other: "{{count}} books on the wishlist",
    stayed_one: "{{count}} book stayed",
    stayed_other: "{{count}} books stayed",
    failed_one: "{{count}} book was not added",
    failed_other: "{{count}} books were not added",
  },
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "This book is not known on this device. Choose where it goes: it waits on the list “Scans to add” until the server can be reached.",
    kept: "ISBN {{isbn}} is on the list “Scans to add”.",
  },
  toAdd: {
    discard: "Discard",
    addAll: "Add all {{count}}",
    scannedToday: "Scanned today at {{time}}",
    scannedOn: "Scanned {{date}}",
    borrowedFrom: "Borrowed from {{name}} since {{date}}",
    borrowedFromNobody: "Borrowed since {{date}}, from whom?",
  },
};

export default scan;

declare module "../types.ts" {
  interface Namespaces {
    scan: typeof scan;
  }
}
