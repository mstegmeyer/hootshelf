const series = {
  series: "Series",
  any: "Any series",
  none: "No series",
  number: "Number",
  placeholder: "Choose or create a series",
  clear: "Clear series",
  create: 'Create "{{name}}"',
  bookOf: "Book {{position}} of <1>{{name}}</1>",
  partOf: "Part of <1>{{name}}</1>",
  bookNumber: "Book {{position}}",
  missingVolume: "Book {{position}} · not in the library",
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
