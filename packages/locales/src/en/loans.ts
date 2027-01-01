const loans = {
  title: "Loans",
  lendBook: "Lend a book",
  addBorrowed: "Add a borrowed book",
  add: "Add",
  sections: {
    lent: "Lent out",
    borrowed: "Borrowed",
    returned: "Returned",
  },
  empty: {
    returned: "No loan has been returned yet.",
  },
  days_one: "{{count}} day",
  days_other: "{{count}} days",
  sameDay: "Same day",
  today: "today",
  lentToName: "Lent to {{name}}",
  borrowedFromName: "Borrowed from {{name}}",
  period: "{{start}} – {{end}}",
  loadMore: "Load more",
  returned: "Returned",
  itsBack: "It's back",
  givenBack: "Given back",
  return: {
    done: "Marked as returned",
    /** One that was lent, or one that we had borrowed. */
    back: "“{{title}}” is back",
    givenBack: "“{{title}}” given back",
    /** At least two; the second also for those of both kinds. */
    allBack: "{{count}} books are back",
    allReturned: "{{count}} books returned",
  },
  lend: {
    dueOn: "Back by (optional)",
    noDueOn: "No date",
    removeDueOn: "Remove date",
    note: "Note (optional)",
    submit: "Lend",
    submitTo: "Lend to {{name}}",
    copyLent: "This copy is already lent out.",
    titleOf: "Lend {{title}}",
    placeKept: "Its place in {{place}} is kept",
    who: "Who gets it?",
    when: "When should it be back?",
    noDay: "No day",
    weeks_one: "{{count}} week",
    weeks_other: "{{count}} weeks",
    pickDay: "Pick a day",
    dueBack: "Due back on {{date}}",
    noReminder: "Without a date, you will not be reminded",
    addNote: "Add a note",
    lendIt: "Lend it",
    choose: "Choose who gets it",
    has: "{{name}} has it",
    hasBook: "{{name}} has {{title}}",
    whichOne: "Which one?",
    whichBook: "Which book?",
    justLent: "It was lent to {{name}} a moment ago.",
    cameBack: "The book has come back since, so nothing was undone.",
    household: {
      youReading: "You're reading this.",
      youReadingPage: "You're reading this (page {{page}}).",
      youReadingTime: "You're reading this (at {{time}}).",
      reading_one: "{{names}} is reading this.",
      reading_other: "{{names}} are reading this.",
      wants_one: "{{names}} wants to read this.",
      wants_other: "{{names}} want to read this.",
    },
  },
  pick: {
    search: "Search the library",
    placeholder: "Title, author or ISBN",
    noMatches: "No book on the shelf matches.",
    noCopy: "This book has no copy to lend.",
    change: "Choose another book",
  },
  /** What stands in the row of a loan and in its "…". */
  card: {
    dueBack: "Due back {{date}}",
    goesBack: "Goes back {{date}}",
    since: "Since {{date}}",
    deleteEntry: "Delete this entry",
    note: "Note: {{note}}",
  },
  menu: {
    labelLent: "More for {{title}}, lent to {{name}}",
    labelBorrowed: "More for {{title}}, borrowed from {{name}}",
  },
  /** The facts in the sheet of a loan. */
  sheet: {
    lentTo: "Lent to",
    borrowedFrom: "Borrowed from",
    since: "Since",
  },
  edit: {
    startedOn: "Started on",
    endedOn: "Returned on",
    dueOn: "Back by",
    note: "Note",
  },
  deleted: "Loan of “{{title}}” deleted",
  loanOf: "The loan of “{{title}}”",
  loanGone: "This loan no longer exists.",
  copyGone: "This copy is no longer in the library.",
  startTooOld: "A loan cannot start before 1900.",
  endBeforeStart: "A loan cannot end before it starts.",
  dueBeforeStart: "A loan cannot be due before it starts.",
  dueReminders: {
    label: "Remind me when loans are due",
    hint: "A notification at 9:00 on the day a book should be back.",
    note: "You get a reminder at 9:00 that day.",
    off: "Reminders are off.",
    turnOn: "Turn on",
    lent: "{{name}} should bring back “{{title}}” today.",
    borrowed: "“{{title}}” goes back to {{name}} today.",
    title: "Loan due",
    denied:
      "Notifications are turned off for Hootshelf. Allow them in the system settings.",
  },
  refused: {
    returned: "This loan has already been returned.",
    invalid: "Check the name and the note.",
  },
};

export default loans;

declare module "../types.ts" {
  interface Namespaces {
    loans: typeof loans;
  }
}
