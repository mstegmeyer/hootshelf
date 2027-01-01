const phonePeople = {
  add: "Lend a book or add someone",
  addBorrowed: "Add a book you borrowed",
  addPerson: "Add someone",
  nothingAway: "Nothing is lent out, and nothing here belongs to someone else.",
  person: {
    has_one: "has {{count}} book",
    has_other: "has {{count}} books",
    lentYou_one: "lent you {{count}} book",
    lentYou_other: "lent you {{count}} books",
  },
  card: {
    sinceToday: "Since today",
    late_one: "{{count}} day late",
    late_other: "{{count}} days late",
    itsPlace: "Its place is {{place}}",
    noPlace: "It has no place yet",
    hasItAgain: "{{name}} has it again",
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
