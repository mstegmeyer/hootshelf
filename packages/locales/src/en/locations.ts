const locations = {
  title: "Places",
  add: "Add place",
  addTitle: "Add a place",
  addInside: "Add a place inside",
  addInsideTitle: "Add a place inside {{name}}",
  addSubmit: "Add",
  edit: "Rename or move",
  editTitle: "Edit {{name}}",
  renameNamed: "Rename {{name}}",
  nameEmpty: "A name cannot be empty.",
  menu: "More for {{name}}",
  name: "Name",
  inside: "Inside",
  topLevel: "Nothing, it is a place of its own",
  nowhere: "Nowhere (a new room or place)",
  newPlace: "New place…",
  find: "Find a place",
  findOrAdd: "Find or add a place",
  latest: "Used lately",
  addNamed: "Add “{{name}}”",
  addNamedIn: "Add “{{name}}” in {{place}}",
  noneFound: "No place has this name.",
  showInside: "Show what is in {{name}}",
  hideInside: "Hide what is in {{name}}",
  save: "Save",
  delete: "Delete place",
  deleteTitle: "Delete {{name}}?",
  deleteText: "Nothing is stored in it. The place will be removed.",
  deleteSubmit: "Delete",
  deleted: "{{name}} deleted.",
  deleteMoveTo: "Move its {{contents}} to",
  bookCount_one: "{{count}} book",
  bookCount_other: "{{count}} books",
  locationCount_one: "{{count}} place",
  locationCount_other: "{{count}} places",
  contentsBoth: "{{books}} and {{locations}}",
  noLocation: "Without a place",
  moveBooks: "Move all books…",
  moveBooksTitle: "Move the books in {{name}}",
  moveBooksTo: "Move to",
  moveBooksChildren:
    "Only the books standing here move. Those in the places inside it stay where they are.",
  moveBooksSubmit: "Move",
  booksMoved_one: "{{count}} copy moved.",
  booksMoved_other: "{{count}} copies moved.",
  cycle: "A place cannot be moved inside itself.",
  exists: "There is already a place with this name in the same spot.",
  notFound: "The place could not be found.",
  empty:
    "No places yet. Start with a place, such as your home, then add rooms and shelves inside it.",
};

export default locations;

declare module "../types.ts" {
  interface Namespaces {
    locations: typeof locations;
  }
}
