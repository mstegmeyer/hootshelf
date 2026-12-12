const reader = {
  read: "Read",
  readLabel: "Read the {{format}} file",
  continue: "Continue",
  protected: "Copy-protected e-books cannot be read in Hootshelf.",
  close: "Close",
  contents: "Contents",
  cannotOpen: "This e-book cannot be opened on this device.",
  percent: "{{percent}}%",
  pageOf: "{{page}} of {{count}}",
  pagesOf: "{{first}}–{{last}} of {{count}}",
  pageLine: "Page {{page}} of {{count}}",
  pagesLeft_one: "{{formatted}} page left in chapter",
  pagesLeft_other: "{{formatted}} pages left in chapter",
  leftInChapter_one: "{{formatted}} left in chapter",
  leftInChapter_other: "{{formatted}} left in chapter",
  backToPage: "Back to page {{page}}",
  backToPercent: "Back to {{percent}}%",
  search: "Search",
  searchPlaceholder: "Search the book",
  results_one: "{{formatted}} result",
  results_other: "{{formatted}} results",
  noResults: "No results",
  searchUnsupported: "This book cannot be searched.",
  hitPage: "page {{page}}",
  look: "Text and theme",
  textSize: "Text size",
  theme: "Theme",
  themes: { light: "Light", sepia: "Sepia", dark: "Dark", auto: "Auto" },
  typeface: "Typeface",
  typefaces: { book: "Book's own", literata: "Literata", system: "System" },
  position: "Position in the book",
};

export default reader;

declare module "../types.ts" {
  interface Namespaces {
    reader: typeof reader;
  }
}
