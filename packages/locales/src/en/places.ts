const places = {
  latest: "Chosen last",
  all: "All places",
  addNamed: "Add “{{name}}”",
  moveTo: "Move to…",
  standsIn: "{{title}} stands in {{place}}",
  standsInMany_one: "{{count}} book stands in {{place}}",
  standsInMany_other: "{{count}} books stand in {{place}}",
  noPlaceNow: "{{title}} has no place now",
  noPlaceNowMany_one: "{{count}} book has no place now",
  noPlaceNowMany_other: "{{count}} books have no place now",
  rename: "Rename",
  moveShelf: "Move this shelf to…",
  moveRoom: "Move this room to…",
  moveAll_one: "Move {{count}} book…",
  moveAll_other: "Move all {{count}} books…",
  delete: "Delete",
  addShelf: "Add a shelf",
  addRoom: "Add a room",
  add: "Add",
  deleteBooks_one: "Where does its {{count}} book go?",
  deleteBooks_other: "Where do its {{count}} books go?",
  ownRoom: "As a room of its own",
  placeGone: "The old place has been deleted.",
  notEmpty: "Something was put there meanwhile, so it stays.",
};

export default places;

declare module "../types.ts" {
  interface Namespaces {
    places: typeof places;
  }
}
