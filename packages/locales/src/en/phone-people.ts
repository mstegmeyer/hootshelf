const phonePeople = {
  add: "Lend a book or add someone",
  addBorrowed: "Add a book you borrowed",
  addPerson: "Add someone",
  house: "In the house",
  nothingAway: "Nothing is lent out, and nothing here belongs to someone else.",
  card: {
    has: "{{name}} has {{title}}",
    youHave: "You have {{name}}’s {{title}}",
    late_one: "{{count}} day late",
    late_other: "{{count}} days late",
    dueBack: "Due back {{date}}",
    goesBack: "Goes back {{date}}",
    remind: "Remind {{name}}",
    isBack: "{{title}} is back",
    itsPlace: "Its place is {{place}}",
    noPlace: "It has no place yet",
    hasItAgain: "{{name}} has it again",
    since: "Since {{date}}",
    someoneElse: "It was someone else",
    cameBack: "It came back another day",
    deleteEntry: "Delete this entry",
    returnedOn: "Returned {{date}}",
    dueMoved: "The due date moved to {{date}} too",
  },
  before: {
    title: "People you lent to before",
    last: "last in {{month}}",
    lastOn: "last loan {{date}}",
    never: "no loan yet",
  },
  contact: {
    lend: "Lend {{name}} a book",
    delete: "Delete {{name}}",
    exists: "There is already someone called {{name}}",
    gone: "This person is not in your list any more.",
  },
  member: {
    finished: "Finished last",
    year: "Everything {{name}} read in {{year}}",
    gone: "This person is not in your household any more.",
  },
  wishlist: {
    title: "Your wishlist",
    explain:
      "What you would like to be given. People open it without an account.",
  },
  history: "Earlier loans",
};

export default phonePeople;

declare module "../types.ts" {
  interface Namespaces {
    "phone-people": typeof phonePeople;
  }
}
