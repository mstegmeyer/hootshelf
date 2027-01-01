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
  renameTitle: "Rename {{name}}",
  renamePress: "{{name}}, rename",
  nameEmpty: "A name cannot be empty.",
  exists: "There is a series {{name}} already.",
  gone: "{{name}} had no books left.",
  volumes_one: "{{owned}} of {{count}}",
  volumes_other: "{{owned}} of {{count}}",
  books_one: "{{count}} book",
  books_other: "{{count}} books",
  read_one: "{{count}} read",
  read_other: "{{count}} read",
  suggested: "Suggested:",
};

export default series;

declare module "../types.ts" {
  interface Namespaces {
    series: typeof series;
  }
}
