const locations = {
  title: "Locations",
  subtitle: "Places, rooms and shelves, nested as deep as you need",
  add: "Add location",
  addTitle: "Add a location",
  addInside: "Add a location inside",
  addInsideTitle: "Add a location inside {{name}}",
  addSubmit: "Add",
  edit: "Rename or move",
  editTitle: "Edit {{name}}",
  menu: "More for {{name}}",
  name: "Name",
  inside: "Inside",
  topLevel: "Nothing, it is a place of its own",
  nowhere: "Nowhere (a new room or place)",
  newPlace: "New place…",
  save: "Save",
  showBooks_one: "Show {{count}} book",
  showBooks_other: "Show {{count}} books",
  delete: "Delete location",
  deleteTitle: "Delete {{name}}?",
  deleteText: "Nothing is stored in it. The location will be removed.",
  deleteSubmit: "Delete",
  deleted: "{{name}} deleted.",
  deleteMoveTo: "Move its {{contents}} to",
  bookCount_one: "{{count}} book",
  bookCount_other: "{{count}} books",
  locationCount_one: "{{count}} location",
  locationCount_other: "{{count}} locations",
  contentsBoth: "{{books}} and {{locations}}",
  noLocation: "No location",
  moveBooks: "Move all books…",
  moveBooksTitle: "Move the books in {{name}}",
  moveBooksTo: "Move to",
  moveBooksChildren:
    "Only the books standing here move. Those in the locations inside it stay where they are.",
  moveBooksSubmit: "Move",
  booksMoved_one: "{{count}} copy moved.",
  booksMoved_other: "{{count}} copies moved.",
  blockedByChildren: "Move or delete the locations inside it first.",
  blockedByBooks_one: "Move its book somewhere else first.",
  blockedByBooks_other: "Move its {{count}} books somewhere else first.",
  cycle: "A location cannot be moved inside itself.",
  empty:
    "No locations yet. Start with a place, such as your home, then add rooms and shelves inside it.",
  noSelection: "Select a location to rename, move or delete it.",
};

export default locations;

declare module "../types.ts" {
  interface Namespaces {
    locations: typeof locations;
  }
}
