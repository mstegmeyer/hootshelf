const marks = {
  bookmarkPage: "Bookmark this page",
  bookmarkMoment: "Bookmark this moment",
  removeBookmark: "Remove bookmark",
  pageBookmarked: "This page is bookmarked",
  added: "Bookmark added",
  removed: "Bookmark removed",
  undo: "Undo",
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
  noEbook: "This book has no e-book file any more. Your bookmarks are kept.",
  noAudiobook:
    "This book has no audiobook file any more. Your bookmarks are kept.",
  yours: "Your bookmarks",
  count_one: "{{formatted}} bookmark",
  count_other: "{{formatted}} bookmarks",
  show: "Show",
  page: "Page {{page}}",
  pageInApp: "Page {{page}} · opens in the phone app",
  notSent: "Bookmark in {{title}}",
};

export default marks;

declare module "../types.ts" {
  interface Namespaces {
    marks: typeof marks;
  }
}
