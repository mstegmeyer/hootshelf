const transcripts = {
  add: "Add a transcript",
  manage: "Manage transcript",
  title: "Transcript",
  intro:
    "With a transcript you can search this audiobook for a line, play from there, and read along while you listen.",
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
    "Nobody can search this audiobook for a line or read along any more. The audiobook stays.",
  chosen: "Is this right?",
  wholeBook: "Whole audiobook",
  lines_one: "{{formatted}} line",
  lines_other: "{{formatted}} lines",
  noLines: "no lines",
  replaces: "This replaces the transcript that is there.",
  save: "Save transcript",
  chooseOthers: "Choose other files",
  saved: "Transcript saved",
  done: "Done",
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
  outdatedTitle: "This audiobook was replaced",
  outdatedText:
    "This device still has the old one. The new one downloads by itself on Wi‑Fi once the player is closed. After that you can play this line.",
  readAlong: {
    action: "Transcript",
    close: "Close the transcript",
    back: "Back to the current line",
    end: "Transcribed up to here",
  },
  transcribe: {
    action: "Transcribe in this browser",
    continue: "Continue ({{done}} of {{total}} done)",
    language: "Spoken language",
    chooseLanguage: "Choose a language",
    model: {
      label: "Speech model",
      best: {
        title: "Best quality",
        text: "Makes the fewest mistakes, but takes longer and needs more memory.",
      },
      small: {
        title: "Small",
        text: "Faster and needs less memory, but mishears more words.",
      },
      maker: "Made by {{name}}",
      converter: "Browser version by {{name}}",
    },
    energy:
      "This uses a lot of energy, and the device may get hot. Keep it plugged in.",
    firstTime:
      "The first time, this downloads {{size}} from Hugging Face and keeps the model in this browser. The audio stays in your household.",
    mobileData: "Better not over mobile data.",
    loadingModel: "Loading the speech model: {{loaded}} of {{total}}",
    running: "Transcribing",
    progress: "{{done}} of {{total}}",
    left: "about {{time}} left",
    keepOpen:
      "Keep this tab open and the computer awake. You can go on using Hootshelf.",
    keepVisible:
      "Keep this tab visible and the computer awake: Safari pauses soon after the tab is hidden or covered. You can go on using Hootshelf.",
    keepInFront: "Keep this page open and in front, with the screen on.",
    stop: "Stop",
    waiting: "This audiobook is next in line, after “{{title}}”.",
    leaveLine: "Take it out of the line",
    offline: "No connection to the server. The lines are kept and sent later.",
    shell: "Transcribing “{{title}}”",
    shellMore_one: "{{formatted}} more in line",
    shellMore_other: "{{formatted}} more in line",
    done: "“{{title}}” is transcribed",
    failed: "Transcribing “{{title}}” stopped early",
    upTo: "Transcribed up to {{time}}. This part can be searched already.",
    made_one:
      "Made in the browser on {{date}} with {{model}} · {{formatted}} line",
    made_other:
      "Made in the browser on {{date}} with {{model}} · {{formatted}} lines",
    again: "Transcribe again",
    startOver: "Start over",
    otherDevice:
      "This transcript was started with {{model}}, which does not run here. Go on with it on a computer, or start over here. That replaces what is done.",
    modelGone:
      "This transcript was started with {{model}}, which Hootshelf no longer offers. You can only start over. That replaces what is done.",
    cannot: {
      noHttps: "Transcribing needs an HTTPS connection.",
      howHttps: "How to set it up",
      noGraphics:
        "This browser or this device's graphics chip cannot run the speech model. Try a current version of Chrome, Safari or Firefox.",
      language:
        "The speech model does not know this audiobook's language ({{language}}).",
    },
    ended: {
      movedOn:
        "This transcript was changed somewhere else, so transcribing stopped here.",
      noModel:
        "The speech model could not be loaded. Check the internet connection and try again.",
      unreadable: "This browser cannot read this audiobook's files.",
      broken:
        "Transcribing stopped because of an error. What was done is saved.",
    },
  },
};

export default transcripts;

declare module "../types.ts" {
  interface Namespaces {
    transcripts: typeof transcripts;
  }
}
