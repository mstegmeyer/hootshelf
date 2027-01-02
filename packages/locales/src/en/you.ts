const you = {
  title: "You",
  open: "{{name}}, settings and server",
  tabs: {
    you: "You",
    listening: "Listening",
    phone: "This phone",
    household: "Household",
    genres: "Genres",
    about: "About",
  },
  saved: "Saved",
  nameEmpty: "Enter a name.",
  nameNotSaved: "Your name was not saved. {{reason}}",
  passwordHint: "Changing it signs you out elsewhere",
  followsPhone: "Language, light and dark follow your phone.",
  listening: {
    skipBack: "Skip back, in seconds",
    skipForward: "Skip forward, in seconds",
    tenHours: "A book of 10 hours takes {{time}}",
  },
  phone: {
    synced: "Everything is on your server",
    checkedNow: "Last checked just now",
    checkedToday: "Last checked today at {{time}}",
    checkedOn: "Last checked {{date}}",
    checkFailed: "The check did not work",
    check: "Check",
    checked: "All there",
    unreachable: "Your server is out of reach",
    waiting_one: "{{count}} change waits on this phone",
    waiting_other: "{{count}} changes wait on this phone",
    nothingWaiting: "Nothing is waiting",
    loans: "Remind me of loans",
    loansHint: "On the day a book is due",
    mobileData: "Download on mobile data",
    mobileDataHint: "Otherwise the books you are reading wait for Wi‑Fi",
    kept: "Kept for the way",
    keptNone: "Nothing is kept on this phone.",
    removed: "{{title}} removed",
  },
  household: {
    add: "Add someone",
    self: "{{name}} (you)",
  },
  about: {
    versions: "Server {{server}}, app {{app}}",
    appVersion: "App {{app}}",
    copy: "Copy",
    copied: "Copied",
    address: "Change the address",
    addressHint: "If your server has moved",
    openSource: "Open-source software",
    inBrowser:
      "E-readers, assistants, catalogues and folders are set up in the browser, under Settings.",
  },
  privacyPolicy: {
    title: "Privacy policy",
    url: "https://hootshelf.com/privacy/",
  },
};

export default you;

declare module "../types.ts" {
  interface Namespaces {
    you: typeof you;
  }
}
