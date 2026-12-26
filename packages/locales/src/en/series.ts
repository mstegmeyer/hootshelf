const series = {
  series: "Series",
  any: "Any series",
  noneFound: "No series has this name.",
  number: "Number",
  placeholder: "Choose or create a series",
  clear: "Clear series",
  create: 'Create "{{name}}"',
  bookOf: "Book {{position}} of <1>{{name}}</1>",
  partOf: "Part of <1>{{name}}</1>",
  bookNumber: "Book {{position}}",
  missingVolume: "Book {{position}} · not in the library",
  noBooks: "{{name}} (no books)",
  menu: "More for {{name}}",
  rename: "Rename…",
  renameTitle: "Rename {{name}}",
  name: "Name",
  save: "Save",
  delete: "Delete series",
  deleteTitle: "Delete {{name}}?",
  deleteSubmit: "Delete",
  exists: "There is already a series with this name.",
  notEmpty: "Remove all books from this series first.",
  suggested: "Suggested:",
};

export default series;

declare module "../types.ts" {
  interface Namespaces {
    series: typeof series;
  }
}
