const find = {
  borrowing: "You are adding a borrowed book",
  stopBorrowing: "Stop adding a borrowed book",
  title: "Find or add",
  scan: "Scan",
  scanStack: "Scan a stack",
  scanHint: "Point at one barcode after the other",
  otherWays: "Other ways in",
  addFile: "Add an e-book or audiobook file",
  uploadFiles: "Upload files",
  uploadFolder: "Upload a folder",
  byHandRow: "Enter a book by hand",
  lately: "Looked at lately",
  yours: "In your library",
  all_one: "Show the {{count}} book",
  all_other: "All {{count}} books",
  addHeading: "Add to your library",
  add: "Add",
  addBook: "Add {{title}}",
  searching: "Looking in the catalogues…",
  nothing: "Nothing called “{{q}}”",
  nothingHint:
    "Try a part of the title, the author or the number under the barcode.",
  enterByHand: "Enter it by hand",
  offline:
    "Your server is out of reach. Books you do not own yet can be looked up when it is back.",
  keep: "Keep for later",
  listed: "This ISBN is on the list “Scans to add”.",
  mine_one: "{{count}} book in your library",
  mine_other: "{{count}} books in your library",
  toAdd_one: "{{count}} to add",
  toAdd_other: "{{count}} to add",
  removeText: "Remove the search “{{q}}”",
  field: "Title, author, person or ISBN",
  openBooks: "Open books",
  commands: "Do",
  goal: "Set a goal",
  toWishlist: "To the wishlist",
  notListed: "It is not in the list",
  silent: "The catalogues do not answer. Enter it by hand.",
  ownFailed: "Your library does not answer.",
  changeSearch: "Search “{{q}}”: change",
  where: {
    wishlist: "Wishlist",
    reading: "Reading",
    onPhone: "On this phone",
    ebook: "E-book",
    audiobook: "Audiobook",
  },
};

export default find;

declare module "../types.ts" {
  interface Namespaces {
    find: typeof find;
  }
}
