const reading = {
  title: "Reading",
  subtitle_one: "{{name}} · {{count}} book finished in {{year}}",
  subtitle_other: "{{name}} · {{count}} books finished in {{year}}",
  statuses: {
    want: "Want to read",
    reading: "Reading",
    read: "Read",
    abandoned: "Abandoned",
  },
  page: "Page {{page}}",
  pageOf: "Page {{page}} of {{total}}",
  timeOf: "{{time}} of {{total}}",
  percent: "{{percent}}%",
  notInLibrary: "Not in the library",
  borrowedFrom: "Borrowed from {{name}}",
  showAll: "Show all",
  showLess: "Show less",
  loadMore: "Load more",
  movedToast: {
    page: "“{{title}}” is at page {{page}}",
    time: "“{{title}}” is at {{time}}",
  },
  finishedToast: {
    marked: "Marked “{{title}}” as read",
    markedOnly: "Marked “{{title}}” as read. {{reason}}",
    undo: "Undo",
    rate: "Rate",
  },
  abandonedToast: {
    marked: "Gave up “{{title}}”",
  },
  notSavedToast: {
    message:
      "Not saved for “{{title}}”: {{place}}. An entry from today is further on.",
    openBook: "Open book",
  },
  format: {
    question: "How did you read it?",
    readAs: "Read as",
  },
  review: {
    title: "Rating, note, format and dates",
    rating: "Your rating",
    stars: "{{rating}} of 5 stars",
    note: "Note",
    noteAndDates: "Note, format and dates",
    dateUnknown: "Date not known",
    visible: "Your rating and note are visible to everyone in the household.",
  },
  book: {
    title: "Reading",
    notSet: "Not set",
    status: "Reading status",
    clear: "Clear status",
    cleared: "Status cleared",
    statusOf: "Your status for “{{title}}”",
    more: "More about your reading status",
    wantSince: "On your list since {{date}}",
    updateProgress: "Update progress",
    started: "Started {{date}}",
    startedUndated: "Start date not known",
    finishedOn: "Finished on {{date}}",
    finishedUndated: "Finished, date not known",
    startedEndUnknown: "Started {{date}}, finish date not known",
    notFinished: "Not finished yet",
    notFinishedTitle: "Not finished yet?",
    notFinishedText: "This removes your rating, your note and the finish date.",
    notFinishedDone: "Back to Reading",
    stoppedOn: "Stopped on {{date}}",
    sinceDay: "Since {{date}}",
    sinceToday: "Reading since today",
    stoppedToday:
      "Stopped today. It stays in your journal, and you can pick it up again.",
    noProgress: "No progress recorded yet",
    history_one: "Read once before",
    history_other: "Read {{count}} times before",
    historyFinished: ", finished {{month}}",
  },
  buy: {
    link: "Buy this book",
    note: "Opens a web page with links to several bookshops. The developer earns a commission on purchases through some of them.",
    // The one place the web app and the phones take the buy page's address from.
    url: "https://hootshelf.com/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Household",
    readOn: "Read, finished {{month}}",
    readingSince: "Reading since {{date}}",
    readingNow: "Reading now",
    empty: "No household reading activity yet.",
    showMore: "Show more",
    activity: {
      started: "{{name}} started <1>{{title}}</1>",
      finished: "{{name}} finished <1>{{title}}</1>",
      abandoned: "{{name}} abandoned <1>{{title}}</1>",
      added: "{{name}} added <1>{{title}}</1>",
      addedTwo: "{{name}} added <1>{{first}}</1> and <2>{{second}}</2>",
      addedMany_one:
        "{{name}} added <1>{{first}}</1>, <2>{{second}}</2> and {{count}} more book",
      addedMany_other:
        "{{name}} added <1>{{first}}</1>, <2>{{second}}</2> and {{count}} more books",
      ownStarted: "You started <1>{{title}}</1>",
      ownFinished: "You finished <1>{{title}}</1>",
      ownAbandoned: "You abandoned <1>{{title}}</1>",
      ownAdded: "You added <1>{{title}}</1>",
      ownAddedTwo: "You added <1>{{first}}</1> and <2>{{second}}</2>",
      ownAddedMany_one:
        "You added <1>{{first}}</1>, <2>{{second}}</2> and {{count}} more book",
      ownAddedMany_other:
        "You added <1>{{first}}</1>, <2>{{second}}</2> and {{count}} more books",
    },
  },
  progress: {
    title: "Update progress",
    page: "I am on page",
    of: "of {{total}}",
    totalPages: "Total pages",
    totalPagesHint: "The book has no page count yet; it is saved with it.",
    percent: "{{percent}}%",
    unit: "Log as",
    unitPage: "Page",
    unitTime: "Time",
    time: "Time reached",
    sinceTime: "{{amount}} since last time",
    since_one: "{{count}} page since last time",
    since_other: "{{count}} pages since last time",
    beyondLastPage_one:
      "This book has {{count}} page. If your edition has more, change the page count under Edit details.",
    beyondLastPage_other:
      "This book has {{count}} pages. If your edition has more, change the page count under Edit details.",
    date: "Read on",
    finished: "I finished the book",
    outranked:
      "{{place}} on {{date}} stays your progress, as it is later or further on. Remove it below to log less.",
    entries: "Logged so far",
    entriesHint: "Remove a wrong entry, then log the right one.",
    entryCount_one: "{{count}} entry",
    entryCount_other: "{{count}} entries",
    removeEntry: "Remove {{place}} on {{date}}",
    entryRemoved: "{{place}} removed",
  },
  finishDate: {
    date: "Finished on",
  },
  refused: {
    notReading: "You are not reading this book any more.",
    beyondLastPage_one:
      "The book has only {{count}} page. If your edition has more, change the page count under Edit details.",
    beyondLastPage_other:
      "The book has only {{count}} pages. If your edition has more, change the page count under Edit details.",
    finished: "A finished book cannot be abandoned.",
    beyondEnd: "The audiobook is only {{total}} long.",
    invalid: "Check the page numbers.",
    notFinished: "The book is no longer marked as read.",
    endsBeforeStart: "The end date cannot be before the start date.",
  },
  tabs: {
    label: "Reading lists",
    reading: "Reading",
    want: "Want to read",
    finished: "Finished",
    abandoned: "Abandoned",
  },
  current: {
    title: "Currently reading",
  },
  want: {
    title: "Want to read",
    borrowed: "Borrowed",
    empty: "Nothing on your list is within reach.",
    menu: "More for {{title}}",
  },
  wishlist: {
    title: "Wishlist",
    empty: "Your wishlist is empty.",
  },
  finished: {
    title: "Finished",
    undated: "No date",
    inLibrary: "In the library",
    empty: "No books finished in {{year}}.",
  },
  abandoned: {
    title: "Abandoned",
    stopped: "Stopped",
    pickUp: "Pick up again",
  },
  changeEntry: "Change your entry",
};

export default reading;

declare module "../types.ts" {
  interface Namespaces {
    reading: typeof reading;
  }
}
