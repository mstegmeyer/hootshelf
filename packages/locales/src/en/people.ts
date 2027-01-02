const people = {
  title: "People",
  addBorrowed: "Add a book you borrowed",
  away: {
    title: "Books that are away",
    overdue: "{{count}} overdue",
    empty: "Every book is at home.",
    showAll: "Show all {{count}}",
  },
  /** Beside a person's name: how many books are between us. */
  counts: {
    has_one: "has {{count}} book",
    has_other: "has {{count}} books",
    lentYou_one: "lent you {{count}} book",
    lentYou_other: "lent you {{count}} books",
  },
  /** The one line under a book's title in a person's card. */
  card: {
    sinceToday: "Since today",
    late_one: "{{count}} day late",
    late_other: "{{count}} days late",
    itsPlace: "Its place is {{place}}",
    noPlace: "It has no place yet",
    hasItAgain: "{{name}} has it again",
  },
  home: {
    title: "Household",
    invite: "Invite someone",
    you: "You",
    reads: "Reads {{title}}",
    readsNothing: "Reads nothing now",
    youRead: "You are reading {{title}}",
    youReadNothing: "You are not reading anything now",
  },
  wishes: "All wishlists",
  noWishes: "Nobody has a book on their wishlist.",
  nothing: "Nothing of yours at the moment",
  returned: {
    everything: "Everything that came back",
  },
  person: {
    lend: "Lend {{name}} a book",
    delete: "Delete {{name}}",
    exists: "There is already someone called {{name}}",
    renamePress: "Rename {{name}}",
    nameEmpty: "A name cannot be empty.",
  },
  member: {
    finished: "Finished last",
    year: "Everything {{name}} read in {{year}}",
    yearYou: "Everything you read in {{year}}",
  },
  wishlist: {
    title: "Your wishlist",
    add: "Add a wish",
  },
  history: "Lent before",
};

export default people;

declare module "../types.ts" {
  interface Namespaces {
    people: typeof people;
  }
}
