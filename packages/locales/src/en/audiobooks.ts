const audiobooks = {
  section: {
    title: "Audiobook",
    none: "No audiobook yet.",
    add: "Add audiobook",
    replace: "Replace",
  },
  file: {
    tracks_one: "{{count}} file",
    tracks_other: "{{count}} files",
    missing: "The files are no longer in the audiobook folder.",
  },
  remove: {
    title: "Remove the audiobook?",
    text: "Its files are deleted from the audiobook folder.",
    last: "Its files are deleted from the audiobook folder. It is the book's last copy or file, so the book leaves the library; if nobody has read or borrowed it, it is deleted.",
    submit: "Remove",
  },
  add: {
    title: "Add an audiobook",
    chooseFiles: "Choose files",
    chooseFolder: "Choose a folder",
    hint: "MP3, M4A or M4B. Several files become one audiobook.",
    fromImport: "From the import folder",
    importEmpty:
      "Nothing is waiting. Copy an audiobook into the folder _import of the audiobook folder on the server.",
    reading: "Reading the files…",
    withAudiobook: "With the audiobook {{name}} ({{length}})",
    leaveOut: "Leave out the audiobook",
    replaceTitle: "Replace the audiobook?",
    replaceText:
      "This book already has an audiobook. Replacing it deletes its files; your place is kept.",
  },
  upload: {
    progress: "{{percent}}% uploaded",
    file: "File {{number}} of {{count}}",
    cancel: "Cancel",
    stopped: "The upload stopped. Choose the same files again to continue.",
    continuing: "Continuing an earlier upload.",
    unsupported: "Only MP3, M4A and M4B files can be added.",
    tooLarge: "A file is too large.",
    duplicate: "This audiobook is already in the library.",
    incomplete: "The upload is not complete.",
  },
};

export default audiobooks;

declare module "../types.ts" {
  interface Namespaces {
    audiobooks: typeof audiobooks;
  }
}
