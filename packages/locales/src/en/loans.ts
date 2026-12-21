const loans = {
  title: "Loans",
  summary: {
    lent_one: "{{count}} book lent out",
    lent_other: "{{count}} books lent out",
    borrowed: "{{count}} borrowed",
  },
  lendBook: "Lend a book",
  addBorrowed: "Add a borrowed book",
  add: "Add",
  sections: { lent: "Lent out", borrowed: "Borrowed", returned: "Returned" },
  showReturned: "Returned loans",
  empty: {
    lent: "Nothing is lent out.",
    borrowed: "You have not borrowed any books.",
    returned: "No loan has been returned yet.",
  },
  borrowedNote:
    "Borrowed books are not part of your library. They stay in your reading history after you give them back.",
  columns: {
    book: "Book",
    lentTo: "Lent to",
    borrowedFrom: "Borrowed from",
    since: "Since",
    goesBackTo: "Goes back to",
    loan: "Loan",
    period: "Period",
    days: "Days",
    actions: "Actions",
  },
  days_one: "{{count}} day",
  days_other: "{{count}} days",
  sameDay: "Same day",
  today: "today",
  dueOn: "Back by {{date}}",
  overdue: "Overdue, back by {{date}}",
  overdueShort: "Overdue",
  lentToName: "Lent to {{name}}",
  borrowedFromName: "Borrowed from {{name}}",
  fromName: "From {{name}}",
  period: "{{start}} – {{end}}",
  noLocation: "No location",
  loadMore: "Load more",
  markReturned: "Mark returned",
  returnedFor: "Mark {{title}} as returned",
  returnedShort: "Returned",
  return: {
    title: "Mark as returned",
    returnedOn: "Returned on",
    done: "Marked as returned",
  },
  lend: {
    title: "Lend this book",
    to: "Lend to",
    copy: "Copy",
    lentOn: "Lent on",
    dueOn: "Back by (optional)",
    noDueOn: "No date",
    removeDueOn: "Remove date",
    note: "Note (optional)",
    submit: "Lend",
    submitTo: "Lend to {{name}}",
    copyLent: "This copy is already lent out.",
    lentTo: "Lent to {{name}}",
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
    title: "Lend a book",
    search: "Search the library",
    placeholder: "Title, author or ISBN",
    noMatches: "No book on the shelf matches.",
    noCopy: "This book has no copy to lend.",
    change: "Choose another book",
  },
  menu: {
    label: "More for {{title}}",
    edit: "Edit loan",
    copyReminder: "Copy reminder",
    shareReminder: "Share reminder",
    delete: "Delete loan",
  },
  edit: {
    title: "Edit loan",
    startedOn: "Started on",
    endedOn: "Returned on",
    dueOn: "Back by",
    note: "Note",
    save: "Save",
  },
  reminder: {
    text: "Hi {{name}}, do you still have my copy of “{{title}}”? No rush, I'd just love it back when you're done.",
    copied: "Reminder copied",
    copyFailed:
      "The reminder could not be copied. The text is selected, so copy it yourself.",
    title: "Reminder for {{name}}",
    label: "Text to send",
  },
  delete: {
    title: "Delete this loan?",
    text: "The loan disappears from the history too. Use this for a loan entered by mistake.",
    submit: "Delete loan",
  },
  endBeforeStart: "A loan cannot end before it starts.",
  dueBeforeStart: "A loan cannot be due before it starts.",
  dueReminders: {
    label: "Remind me when loans are due",
    hint: "A notification at 9:00 on the day a book should be back.",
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
