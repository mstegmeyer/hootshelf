const activity = {
  running: {
    transcript: "Writing a transcript",
    import: "Importing books",
    upload: "Uploading",
  },
  done: {
    transcript: "Transcript ready",
    import: "Import finished",
    upload: "Upload finished",
  },
  failed: {
    transcript: "Transcript stopped",
    import: "Import stopped",
    upload: "Upload stopped",
  },
  more_one: "{{formatted}} more",
  more_other: "{{formatted}} more",
  toDecide_one: "{{formatted}} to decide",
  toDecide_other: "{{formatted}} to decide",
  newBooks_one: "{{formatted}} new book",
  newBooks_other: "{{formatted}} new books",
  reading_one: "{{formatted}} read",
  reading_other: "{{formatted}} reads",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} audiobook",
  audiobooks_other: "{{formatted}} audiobooks",
};

export default activity;

declare module "../types.ts" {
  interface Namespaces {
    activity: typeof activity;
  }
}
