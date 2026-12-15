const library = {
  title: "Library",
  books_one: "{{count}} book",
  books_other: "{{count}} books",
  inPlaces_one: "in {{count}} place",
  inPlaces_other: "in {{count}} places",
  lentOut: "{{count}} lent out",
  search: "Search the library",
  searchPlaceholder: "Title, author or ISBN",
  searchShortcut: "Search the library (/)",
  bookList: "Books",
  gridView: "Grid view",
  listView: "List view",
  lentOutFilter: "Lent out",
  clearFilter: "Remove filter {{filter}}: {{value}}",
  location: {
    label: "Place",
    any: "All places",
    none: "Not placed",
  },
  format: {
    label: "Format",
    any: "Any",
    print: "Print",
    ebook: "E-book",
    audiobook: "Audiobook",
  },
  reading: {
    label: "Status",
    any: "Any",
    want: "Want to read",
    reading: "Reading",
    read: "Read",
    abandoned: "Abandoned",
    none: "No status",
  },
  anyGenre: "Any genre",
  sort: {
    label: "Sort",
    series: "Number in the series",
    added: "Recently added",
    title: "Title",
    author: "Author",
  },
  sheet: {
    title: "Sort and filter",
    active: "Sorting or filters are on",
    sortBy: "Sort by",
    reset: "Reset",
    done: "Done",
    back: "Back",
    findSeries: "Find a series",
    close: "Close",
  },
  columns: {
    book: "Book",
    location: "Location",
    format: "Format",
    reading: "My reading",
    pages: "Pages",
  },
  youReadThis: "You have read this",
  lentTo: "Lent to {{name}}",
  noLocation: "No location",
  readingProgress: "Reading · {{progress}}%",
  shown: "{{shown}} of {{total}} shown",
  moreOnScroll: "more load as you scroll",
  empty: "Your library is empty.",
  emptyHow:
    "Type an ISBN, search by title, or scan barcodes with the phone app.",
  addFirst: "Add your first book",
  noMatches: "No books match your search and filters.",
  clearFilters: "Clear search and filters",
  didYouMean: "Did you mean:",
  lookUpInCatalogues: "Look up “{{q}}” in the catalogues",
  selection: {
    start: "Select",
    bar: "Selected books",
    count_one: "{{count}} selected",
    count_other: "{{count}} selected",
    move: "Move…",
    genre: "Genre…",
    remove: "Remove…",
    selectAll: "Select all shown",
    cancel: "Cancel",
    moveTitle: "Move books",
    moveTo: "Move to",
    noLocation: "No location",
    moveFrom: "Moves the copies that are in {{place}}.",
    moveSubmit: "Move",
    moved_one: "Moved {{count}} book.",
    moved_other: "Moved {{count}} books.",
    skipped_one:
      "{{count}} book without a copy (e-book or audiobook only) stayed as it is.",
    skipped_other:
      "{{count}} books without a copy (e-book or audiobook only) stayed as they are.",
    skippedFrom_one:
      "{{count}} book without a copy in {{place}} stayed as it is.",
    skippedFrom_other:
      "{{count}} books without a copy in {{place}} stayed as they are.",
    genreTitle: "Set the genre",
    genreSubmit: "Set genre",
    genreSet_one: "Set the genre of {{count}} book.",
    genreSet_other: "Set the genre of {{count}} books.",
  },
};

export default library;

declare module "../types.ts" {
  interface Namespaces {
    library: typeof library;
  }
}
