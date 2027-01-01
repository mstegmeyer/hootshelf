const common = {
  mostUsed: "Used most",
  appName: "Hootshelf",
  documentTitle: "{{page}} · {{appName}}",
  nav: {
    today: "Today",
    find: "Find",
    main: "Main",
    library: "Library",
    reading: "Reading",
    household: "Household",
    statistics: "Statistics",
    journal: "Journal",
    loans: "Loans",
    locations: "Places",
    addBook: "Add book",
    skipToContent: "Skip to content",
  },
  account: {
    menu: "Account: {{name}}",
    language: "Language",
    languageAuto: "Automatic (as in the browser)",
    appearance: "Appearance",
    appearanceAuto: "Automatic",
    appearanceLight: "Light",
    appearanceDark: "Dark",
    users: "Users",
    signOut: "Sign out",
    signOutFailed: "Signing out failed. You are still signed in.",
  },
  pages: {
    empty: "Nothing here yet.",
  },
  form: {
    name: "Name",
    email: "Email",
    password: "Password",
    passwordHint: "At least 8 characters",
    cancel: "Cancel",
    save: "Save",
    close: "Close",
    done: "Done",
    chooseFile: "Choose file",
    noFileChosen: "No file chosen",
    required: "Required",
  },
  action: {
    send: "Send",
    copy: "Copy",
    copied: "Copied",
    saved: "Saved",
    undo: "Undo",
    undone: "Undone",
    about: "{{word}}: {{about}}",
  },
  order: {
    earlier: "Earlier",
    later: "Later",
    toTop: "To the top",
    place: "Place {{place}} of {{total}}",
  },
  discard: {
    title: "Discard what you typed?",
    text: "Closing this window throws away what you entered.",
    keep: "Keep editing",
    confirm: "Discard",
  },
  dayMenu: {
    today: "Today",
    yesterday: "Yesterday",
    other: "Another day",
    unknown: "I do not remember",
  },
  duration: {
    hoursMinutes: "{{hours}} h {{minutes}} min",
    minutes: "{{minutes}} min",
  },
  time: {
    hours: "Hours",
    minutes: "Minutes",
    seconds: "Seconds",
    hoursUnit: "h",
    minutesUnit: "min",
    secondsUnit: "s",
  },
  toast: {
    label: "Notification",
    region: "Notifications ({hotkey})",
    close: "Dismiss",
  },
  errors: {
    generic: "Something went wrong. Please try again.",
    network: "The server cannot be reached.",
    notDeleted: "{{name}} could not be deleted. {{reason}}",
    notSaved: "{{name}} was not saved. {{reason}}",
    dayInFuture: "A day cannot be in the future.",
    retry: "Try again",
    pageTitle: "Something went wrong",
    pageFailed: "{{page}} could not be opened",
    thisPageFailed: "This page could not be opened",
    pageFailedText: "Your books are fine. This page made a mistake.",
    notFoundTitle: "Page not found",
    notFoundText: "The page you are looking for does not exist.",
    backToLibrary: "Back to the library",
  },
};

export default common;

declare module "../types.ts" {
  interface Namespaces {
    common: typeof common;
  }
}
