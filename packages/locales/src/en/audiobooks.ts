const audiobooks = {
  section: {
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
    fromLibrary: "Delete from library",
    action: "Remove this audiobook",
  },
  add: {
    title: "Add an audiobook",
    chooseFiles: "Choose files",
    chooseFolder: "Choose a folder",
    hint: "MP3, M4A or M4B. Several files become one audiobook.",
    fromImport: "From the import folder",
    importEmpty:
      "Nothing is waiting. Copy an audiobook into the folder _import of the audiobook folder on the server.",
    importMany: "Many audiobooks? Import them from the server’s folder.",
    reading: "Reading the files…",
    withAudiobook: "With the audiobook {{name}} ({{length}})",
    leaveOut: "Leave out the audiobook",
    replaceTitle: "Replace the audiobook?",
    replaceText:
      "This book already has an audiobook. Replacing it deletes its files; your place is kept.",
    added: "Added the audiobook",
    replaced: "Replaced the audiobook",
  },
  downloads: {
    row: "Audiobook · {{size}}",
  },
  listen: "Listen",
  continue: "Continue listening",
  continueShort: "Continue",
  player: {
    play: "Play",
    pause: "Pause",
    back: "Back {{count}} seconds",
    forward: "Forward {{count}} seconds",
    playShortcut: "Play (Space)",
    pauseShortcut: "Pause (Space)",
    backShortcut: "Back {{count}} seconds (←)",
    forwardShortcut: "Forward {{count}} seconds (→)",
    speed: "Speed",
    slower: "Slower",
    faster: "Faster",
    chapters: "Chapters",
    chapter: "Chapter {{number}}",
    position: "Position in the chapter",
    close: "Close the player",
    stop: "Stop the audiobook",
    openBook: "Open the book",
    expand: "Show the player controls",
    region: "Audiobook player",
    finish: "Finish book",
    ended: "You reached the end.",
    failed: "This audiobook cannot be played right now.",
    waiting: "Waiting for a connection…",
    missing: "The files of this audiobook are missing on the server.",
    missingAdmin:
      "The files of this audiobook are missing on the server. Add the audiobook again from its book page.",
    open: "Open",
    justLooking: "Just looking",
    askListening: "Are you listening to this book?",
    yesTrack: "Yes, track progress",
    sleep: "Sleep timer",
    sleepPill: "Sleep timer",
    sleepOff: "Off",
    sleepMinutes: "{{count}} minutes",
    sleepChapter: "End of chapter",
    sleepOn: "Stops in {{time}}",
    sleepOnChapter: "Stops at the end of the chapter",
  },
  listening: {
    skipBack: "Skip back",
    skipForward: "Skip forward",
    seconds: "{{count}} seconds",
    rewind: "Go back a little after a pause",
    rewindHint: "Play starts a few seconds earlier, more after a longer pause.",
    shake: "Shake to restart the sleep timer",
    shakeHint:
      "Shake the phone while the timer runs, or shortly after it has stopped the book.",
  },
  car: {
    continue: "Continue",
    listening: "Listening",
    downloaded: "Downloaded",
    chapters: "Chapters",
    nowPlaying: "Now Playing",
    emptySignedOut: "Sign in to Hootshelf on your phone.",
    emptyNoDownloads:
      "Listen to a book in Hootshelf on your phone, and it shows up here.",
    needsConnection: "Needs a connection",
    previousChapter: "Previous chapter",
    nextChapter: "Next chapter",
  },
};

export default audiobooks;

declare module "../types.ts" {
  interface Namespaces {
    audiobooks: typeof audiobooks;
  }
}
