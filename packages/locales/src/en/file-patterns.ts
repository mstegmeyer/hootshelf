const filePatterns = {
  demoNotice: "In the demo, file patterns cannot be changed.",
  layouts: {
    label: "Layout",
    title: "Author / Title",
    series: "Author / Series / Title",
    flat: "No author folders",
    own: "Own patterns",
  },
  ownHint: "Put together from words such as {author} and {title}",
  withoutSeries: "Without a series: {{path}}",
  fields: {
    ebook: "E-books",
    audiobook: "Audiobooks in one file",
    tracks: "Audiobooks in several files",
  },
  insertWord: "Insert a word",
  wordsOpen: "The list of words is open. Press the down arrow to choose one.",
  wordsHint:
    "If a book has no series, {series} and {number - } are left out, dash included.",
  preview: "Preview",
  hidePreview: "Hide preview",
  noSeries: "(no series)",
  more: "and {{count}} more",
  move: {
    ebooks_one: "{{count}} e-book",
    ebooks_other: "{{count}} e-books",
    audiobooks_one: "{{count}} audiobook",
    audiobooks_other: "{{count}} audiobooks",
    title: "Move {{files}}?",
    titleBoth: "Move {{ebooks}} and {{audiobooks}}?",
    synced:
      "Folders that you sync, for example to an e-reader, are synced again.",
    now: "Now",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Then",
    confirm: "Save and move",
  },
  moving: "Moving {{done}} of {{total}}",
  saved: "Saved",
  notMoved_one: "{{count}} file could not be moved. The server's log says why.",
  notMoved_other:
    "{{count}} files could not be moved. The server's log says why.",
  checking: "Checking files…",
  errors: {
    filesMoving:
      "Nothing was saved, because files were being moved. Save again once they are done.",
    invalidPattern:
      "The server does not accept these patterns. Reload the page.",
  },
  problems: {
    empty: "Enter a pattern or choose a layout.",
    tooLong: "A pattern has at most 200 characters.",
    brace: "A brace is missing its partner.",
    severalWords: "Only one word fits in a pair of braces: {{part}}",
    unknownWord: "There is no word {{part}}.",
    use: "Use {{word}}",
    slashInBraces: "Put the / outside the braces: {{part}}",
    noTitle: "Add {title}, so that every book has its own name.",
    noFolder: "Add a / after {title}, so that the files share a folder.",
    noTrack: "Add {track}, so that every file has its own name.",
    trackBeforeFolder: "Put {{part}} after the folder with {title}.",
  },
};

export default filePatterns;

declare module "../types.ts" {
  interface Namespaces {
    "file-patterns": typeof filePatterns;
  }
}
