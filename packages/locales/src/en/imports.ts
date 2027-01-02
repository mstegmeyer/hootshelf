const imports = {
  title: "Import e-books",
  subtitle:
    "EPUBs and PDFs copied into the import folder on the server, a Calibre library too",
  empty:
    "The import folder holds no e-books. Copy EPUB or PDF files, or a Calibre library, into _import in the e-book folder, then check again.",
  inAudiobookFolder:
    "Some of these e-books are in _import in the audiobook folder. Version 2 will no longer look there: from now on, copy e-books into _import in the e-book folder.",
  checkAgain: "Check again",
  reading: "Reading the import folder…",
  actions: {
    attach: "Add to “{{title}}”",
  },
  series: "Book {{position}} of {{name}}",
  calibre: "Calibre",
  catalogues: "Catalogues",
  fetch: {
    action: "Fetch the details of {{title}} from the catalogues",
    revert: "Back to the details from {{source}}",
    files: "the file",
    notFound: "No catalogue knows this book.",
    unavailable: "The catalogues cannot be reached. Try again later.",
    byIsbn: "Found by ISBN.",
    otherBook: "The file’s ISBN belongs to “{{title}}”.",
    byTitle: "Found by title and author.",
    chooseAnother: "Choose another",
    unsure: "The catalogues are not sure which book this is.",
    choose: "Choose the book",
    which: "Which book is it?",
  },
  problems: {
    edition_unanswered:
      "The catalogues did not answer for the edition you picked",
    duplicate_file: "Already in the library",
    format_exists: "The matching book has a file of this format already",
    unsupported_file: "Not an EPUB or PDF",
    unreadable_file: "The file could not be read",
    file_too_large: "Too large",
    isbn_taken: "Another book has this ISBN",
    not_found: "No longer in the import folder",
    other: "Could not be added",
  },
  openBook: "Open book",
  start_one: "Import {{count}} book",
  start_other: "Import {{count}} books",
  progress: "Imported {{done}} of {{count}}",
  stop: "Stop",
  stopped: "Stopped. What was not imported is still in the import folder.",
  groups: {
    ready_one: "{{formatted}} ready.",
    ready_other: "{{formatted}} ready.",
    decision_one: "{{formatted}} needs a decision.",
    decision_other: "{{formatted}} need a decision.",
    problem_one: "{{formatted}} cannot be read.",
    problem_other: "{{formatted}} cannot be read.",
    here_one: "{{formatted}} is in the library already.",
    here_other: "{{formatted}} are in the library already.",
  },
  nothingToDo: "Nothing to do.",
  yourTurn: "Your turn.",
  showList: "Show the list",
  hideList: "Hide the list",
  leaveOut: "Leave it out",
  putBack: "Put it back in",
  leftOut: "Left out",
  itsNew: "It is a new book",
  addTo: "Add to the book on {{place}}",
  addToIt: "Add to the book you have",
  lookFor: "Look for it",
  oneMore: "One more is ready",
  couldBe: "{{title}} could be one of these:",
  hereAlready: "{{title}}: the book has a file of this format already.",
  replaceFile: "Replace its file on the page of {{title}}",
  lookAtThem: "Look at them",
  backToRest: "Back to the rest",
  importMore_one: "Import {{count}} more",
  importMore_other: "Import {{count}} more",
  arrived_one: "{{formatted}} new book in your library",
  arrived_other: "{{formatted}} new books in your library",
  failed_one: "{{count}} could not be imported and stays in the import folder.",
  failed_other:
    "{{count}} could not be imported and stay in the import folder.",
  audiobooks: {
    title: "Import audiobooks",
    subtitle: "Audiobooks copied into the import folder on the server.",
    guide: "Moving from Audible?",
    empty:
      "The import folder holds no audiobooks. Copy them into _import in the audiobook folder, wait until copying has finished, then check again.",
    missing: "Missing: {{gaps}}.",
    gaps: {
      authors: "author",
      description: "description",
      genre: "genre",
      publishedYear: "year",
      cover: "cover",
    },
    problems: {
      unreadable_file: "A file could not be read. Is it still being copied?",
      format_exists: "The matching book has an audiobook already",
      mixed_folder:
        "Files of several audiobooks. Sort them into a folder per book.",
      crowded_folder:
        "Other books lie in this folder too. Move them out first.",
      changed:
        "The files have changed since. Wait until copying has finished, then check again.",
    },
  },
  readingHistory: {
    title: "Import reading history",
    subtitle: "From Goodreads or StoryGraph",
    uploadTitle: "Choose a CSV export",
    uploadHint:
      "Upload a CSV exported from Goodreads or StoryGraph. Nothing is added until you review and confirm the preview.",
    chooseFile: "Choose CSV file",
    parsing: "Reading CSV and matching with your library…",
    unsupportedFormat:
      "This file is not a recognised Goodreads or StoryGraph CSV export.",
    emptyCsv: "This CSV file contains no books to import.",
    source: {
      goodreads: "Goodreads export",
      storygraph: "StoryGraph export",
    },
    filters: {
      all: "All ({{count}})",
      matched: "Matched ({{count}})",
      lookedUp: "Looked up ({{count}})",
      notFound: "Not found ({{count}})",
      alreadyImported: "Already imported ({{count}})",
    },
    lookup: {
      pending_one: "{{count}} book not yet checked in catalogues.",
      pending_other: "{{count}} books not yet checked in catalogues.",
      running: "Looking up details in catalogues ({{done}} of {{total}})…",
      start: "Look up in catalogues",
      resume: "Resume lookup",
      stop: "Stop lookup",
      unavailable:
        "The catalogues could not be reached. You can resume later or import using the details from the CSV.",
    },
    badges: {
      matchedIsbn: "In library (ISBN)",
      matchedTitle: "In library (title & author)",
      lookedUp: "Found in catalogues",
      notFound: "Not found in catalogues",
      pending: "Not checked yet",
      alreadyImported: "Already in your reading history",
    },
    statuses: {
      read: "Read",
      reading: "Reading",
      want: "Want to read",
      abandoned: "Abandoned",
    },
    notices: {
      skipped_one: "{{count}} row in the file has no title and was left out.",
      skipped_other:
        "{{count}} rows in the file have no title and were left out.",
      repeated_one: "{{count}} book appears more than once in the file.",
      repeated_other: "{{count}} books appear more than once in the file.",
      unreadable_one:
        "{{count}} entry has a date, page count or rating that could not be read.",
      unreadable_other:
        "{{count}} entries have a date, page count or rating that could not be read.",
    },
    hints: {
      repeated: "Same book as line {{line}} of the file",
      dates: "Date could not be read",
      pages: "Page count could not be read",
      rating: "Rating could not be read",
    },
    columns: {
      book: "Book",
      match: "Match",
      action: "Action",
    },
    actions: {
      match: "Match “{{title}}”",
      create: "Add book (not owned)",
      skip: "Skip",
    },
    actionLabel: "What to do with {{title}}",
    start_one: "Import {{count}} entry",
    start_other: "Import {{count}} entries",
    nothingChosen: "Nothing chosen to import",
    discard: "Start over",
    doneSummary:
      "Imported {{readings}} reading entries ({{books}} new books added, {{skipped}} skipped).",
    toReading: "Go to Reading",
    toStatistics: "View Statistics",
  },
};

export default imports;

declare module "../types.ts" {
  interface Namespaces {
    imports: typeof imports;
  }
}
