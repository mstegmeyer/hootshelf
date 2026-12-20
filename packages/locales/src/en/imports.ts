const imports = {
  title: "Import e-books",
  subtitle:
    "EPUBs and PDFs copied into the import folder on the server, a Calibre library too",
  menu: "Import e-books",
  empty:
    "The import folder holds no e-books. Copy EPUB or PDF files, or a Calibre library, into _import in the audiobook folder, then check again.",
  checkAgain: "Check again",
  reading: "Reading the import folder…",
  actionLabel: "What to do with {{title}}",
  actions: {
    new: "New book",
    attach: "Add to “{{title}}”",
    skip: "Skip",
  },
  series: "Book {{position}} of {{name}}",
  calibre: "Calibre",
  catalogues: "Catalogues",
  fetch: {
    action: "Fetch the details of {{title}} from the catalogues",
    revert: "Back to the details from {{source}}",
    files: "the file",
    notFound: "No catalogue knows this ISBN",
    unavailable: "The catalogues cannot be reached. Try again later.",
  },
  problems: {
    duplicate_file: "Already in the library",
    format_exists: "The matching book has a file of this format already",
    unsupported_file: "Not a readable EPUB or PDF",
    file_too_large: "Too large",
    isbn_taken: "Another book has this ISBN",
    not_found: "No longer in the import folder",
    other: "Could not be added",
  },
  openBook: "Open book",
  start_one: "Import {{count}} book",
  start_other: "Import {{count}} books",
  nothingChosen: "Nothing chosen to import",
  progress: "Imported {{done}} of {{count}}",
  stop: "Stop",
  stopped: "Stopped. What was not imported is still in the import folder.",
  done_one: "{{count}} book imported.",
  done_other: "{{count}} books imported.",
  failed_one: "{{count}} could not be imported and stays in the import folder:",
  failed_other:
    "{{count}} could not be imported and stay in the import folder:",
  toLibrary: "Go to the library",
};

export default imports;

declare module "../types.ts" {
  interface Namespaces {
    imports: typeof imports;
  }
}
