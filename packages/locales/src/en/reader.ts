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
  lineSpacing: "Line spacing",
  lineSpacings: { book: "As in the book", wider: "Wider", widest: "Widest" },
  margins: "Margins",
  marginOptions: { narrow: "Narrow", book: "As in the book", wide: "Wide" },
  position: "Position in the book",
  question: {
    start: "Are you reading this book?",
    startText: "Hootshelf then logs your progress as you turn the pages.",
    again: "Read this book again?",
    pickUp: "Pick this book up again?",
    againText:
      "Hootshelf then goes to the beginning and logs your progress as you turn the pages.",
  },
  startReading: "Start reading",
  readAgain: "Read again",
  justLooking: "Just looking",
  more: "More",
  finishBook: "Finish book",
  back: "Back",
  previousPage: "Previous page",
  nextPage: "Next page",
  smallerText: "Smaller text",
  largerText: "Larger text",
  noContents: "No table of contents",
};

export default reader;

declare module "../types.ts" {
  interface Namespaces {
    reader: typeof reader;
  }
}
