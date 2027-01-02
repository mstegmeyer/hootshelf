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
    lookup: {
      looking: "Looking up…",
      running: "Looking up details in catalogues ({{done}} of {{total}})…",
      unavailable:
        "The catalogues could not be reached. Try again, or import with the details from the CSV.",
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
    },
    hints: {
      dates: "Date could not be read",
      pages: "Page count could not be read",
      rating: "Rating could not be read",
    },
    problems_one: "{{formatted}} row could not be read in full.",
    problems_other: "{{formatted}} rows could not be read in full.",
    withoutCell_one: "This row comes in without that cell.",
    withoutCell_other: "These rows come in without those cells.",
    skippedLines: "Lines: {{lines}}",
    broughtIn: "This was brought in already.",
    inLibrary: "In your library",
    found: "Found in catalogues",
    line: "Line {{line}}",
    twice: "“{{title}}” is {{times}} times in the file.",
    both: "Both",
    all: "All {{times}}",
    unknownBook: "No catalogue knows “{{title}}”.",
    addWithout: "Add it without details",
    addAll: "Add all {{formatted}} without details",
    moreReady_one: "{{formatted}} more is ready",
    moreReady_other: "{{formatted}} more are ready",
    start_one: "Import {{count}} read",
    start_other: "Import {{count}} reads",
    imported_one: "{{formatted}} read imported",
    imported_other: "{{formatted}} reads imported",
    already_one: "{{formatted}} was in your history already.",
    already_other: "{{formatted}} were in your history already.",
    here_one: "{{formatted}} is in your history already.",
    here_other: "{{formatted}} are in your history already.",
    toJournal: "Open the Journal",
    another: "Choose another file",
    showMore: "Show more",
    discard: "Start over",
  },
};

export default imports;

declare module "../types.ts" {
  interface Namespaces {
    imports: typeof imports;
  }
}
