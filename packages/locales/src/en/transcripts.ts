const transcripts = {
  menu: "Transcript…",
  title: "Transcript",
  intro:
    "With a transcript you can search this audiobook for a line and play from there.",
  format:
    "Upload a WebVTT file (.vtt), as whisper.cpp and most tools write it: one for the whole audiobook, or one for each of its files.",
  upload: "Upload a transcript",
  uploadAnother: "Upload another",
  added_one: "Added on {{date}} · {{formatted}} line",
  added_other: "Added on {{date}} · {{formatted}} lines",
  noCopy:
    "It is only in Hootshelf's database: another file has the name it needs beside the audio, or the folder cannot be written to.",
  download: "Download (VTT)",
  remove: "Remove",
  removeTitle: "Remove the transcript?",
  removeText:
    "Nobody can search this audiobook for a line any more. The audiobook stays.",
  chosen: "Is this right?",
  wholeBook: "Whole audiobook",
  lines_one: "{{formatted}} line",
  lines_other: "{{formatted}} lines",
  noLines: "no lines",
  replaces: "This replaces the transcript that is there.",
  save: "Save transcript",
  chooseOthers: "Choose other files",
  saved: "Transcript saved",
  refused: {
    unknownLength:
      "Hootshelf could not read how long “{{track}}” is, so the times after it would be wrong. This audiobook cannot have a transcript.",
    // `count` is the number of the audiobook's files.
    wrongNumber_one:
      "This audiobook has one file, and you chose {{files}}. Choose one transcript.",
    wrongNumber_other:
      "This audiobook has {{formatted}} files, and you chose {{files}}. Choose one transcript for all of it, or one for each file.",
    notWebVtt: "“{{file}}” is not a WebVTT file.",
    noLines: "“{{file}}” has no lines.",
    afterEnd:
      "“{{file}}” has a line at {{start}}, but its audio ends at {{end}}. Does it belong to another audiobook?",
    replaced:
      "This audiobook was replaced in the meantime. Close this and try again.",
    tooLarge: "These files are too large.",
  },
  replaceAudiobook:
    "If it has a transcript, that is removed too, unless the new files bring one.",
  search: "Search in audiobook",
  searchField: "A line you remember",
  searchAll: "Search in audiobooks",
  inAudiobooks: "In audiobooks",
  showAll: "Show all",
  nothing: "No line found.",
  typeMore: "Type at least three letters.",
  tooMany: "These are the first {{formatted}}. Add a word to see fewer.",
  playFrom: "Play from {{time}}",
};

export default transcripts;

declare module "../types.ts" {
  interface Namespaces {
    transcripts: typeof transcripts;
  }
}
