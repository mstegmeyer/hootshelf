const marks = {
  bookmarkPage: "Bookmark this page",
  bookmarkMoment: "Bookmark this moment",
  removeBookmark: "Remove bookmark",
  pageBookmarked: "This page is bookmarked",
  added: "Bookmark added",
  removed: "Bookmark removed",
  undo: "Undo",
  savedAt: "Saved at {{time}}",
  addNote: "Add note",
  editNote: "Edit note",
  note: "Note",
  done: "Done",
  yourNote: "Your note",
  remove: "Remove",
  bookmarks: "Bookmarks",
  empty: "No bookmarks yet",
  emptyReading: "Tap the bookmark while reading to remember a page.",
  emptyListening: "Tap the bookmark while listening to remember a moment.",
  failed: "Could not save the bookmark.",
  backToPlace: "Back to where you were",
  earlier: "From an earlier file",
  earlierText:
    "The file was replaced, and these places are not in the new one. Text and notes are kept.",
  noEbook:
    "This book has no e-book file any more. Your bookmarks and highlights are kept.",
  noAudiobook:
    "This book has no audiobook file any more. Your bookmarks are kept.",
  yours: "Your bookmarks",
  count_one: "{{formatted}} bookmark",
  count_other: "{{formatted}} bookmarks",
  show: "Show",
  page: "Page {{page}}",
  pageInApp: "Page {{page}} · opens in the phone app",
  notSent: "Bookmark in {{title}}",
  saved: "Saved",
  highlight: "Highlight",
  highlightAction: "Highlight",
  colour: "Colour",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  pink: "Pink",
  extended: "Highlight extended",
  extendedUnshared: "Highlight extended. It is no longer shared.",
  share: "Share with household",
  sharePrivate: "Only you see this.",
  shareOthers:
    "Others see the passage, your note and your name in the book's details.",
  shareOfflineOff:
    "Takes effect when this phone is online again. Until then others still see it.",
  shareOfflineOn: "Others see it once this phone is online again.",
  shareSelection: "Share",
  noteField: "Add a note",
  removeHighlight: "Remove highlight",
  highlightRemoved: "Highlight removed",
  highlightRemovedOffline:
    "Highlight removed. Others see it until this phone is online.",
  stopSharing: "Stop sharing",
  sharingStopped: "Sharing stopped",
  sharingStoppedOffline:
    "Sharing stopped. Others see it until this phone is online.",
  sharedWithHousehold: "Shared with household",
  sharedHighlights: "Shared highlights",
  sharedBy_one: "{{name}}: {{formatted}} highlight",
  sharedBy_other: "{{name}}: {{formatted}} highlights",
  highlightsOf: "{{name}}'s highlights",
  yourShared: "Your shared highlights",
  you: "You",
  yoursAll: "Your bookmarks and highlights",
  highlightCount_one: "{{formatted}} highlight",
  highlightCount_other: "{{formatted}} highlights",
  notSentHighlight: "Highlight in {{title}}",
  saveFailed: "Could not save the highlight.",
  tooLong: "This is too long for one highlight.",
  notesTooLong: "The notes together are too long for one highlight.",
  exportMarkdown: "Export as text (Markdown)",
  exportName: "{{title}} – highlights.md",
};

export default marks;

declare module "../types.ts" {
  interface Namespaces {
    marks: typeof marks;
  }
}
