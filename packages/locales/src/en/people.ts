const people = {
  title: "People",
  addBorrowed: "Add a book you borrowed",
  away: {
    title: "Books that are away",
    overdue: "{{count}} overdue",
    empty: "Every book is at home.",
    showAll: "Show all {{count}}",
  },
  /**
   * What somebody has, under their name. `1` is the book, `2` stands out. The
   * dates are such as "October 18", or "Oct 18, 2026" in another year.
   */
  has: {
    since: "Has <1>{{title}}</1> since {{date}}",
    sinceToday: "Has <1>{{title}}</1> since today",
    due: "Has <1>{{title}}</1> since {{date}}, back by {{due}}",
    dueSinceToday: "Has <1>{{title}}</1> since today, back by {{due}}",
    overdue_one:
      "Has <1>{{title}}</1> since {{date}}, <2>overdue: due {{due}}, {{count}} day ago</2>",
    overdue_other:
      "Has <1>{{title}}</1> since {{date}}, <2>overdue: due {{due}}, {{count}} days ago</2>",
  },
  /** What somebody has lent us, under their name. */
  lentUs: {
    since: "You have <1>{{title}}</1> of theirs since {{date}}",
    sinceToday: "You have <1>{{title}}</1> of theirs since today",
    due: "You have <1>{{title}}</1> of theirs, back by {{due}}",
    overdue_one:
      "You have <1>{{title}}</1> of theirs, <2>overdue: due {{due}}, {{count}} day ago</2>",
    overdue_other:
      "You have <1>{{title}}</1> of theirs, <2>overdue: due {{due}}, {{count}} days ago</2>",
  },
  /** Under "Undo" of a book that has just come back. */
  itsPlace: "Its place is {{place}}",
  home: {
    title: "At home",
    invite: "Invite someone",
    you: "You",
    reads: "Reads {{title}}",
    readsNothing: "Reads nothing now",
    youRead: "You are reading {{title}}",
    youReadNothing: "You are not reading anything now",
  },
  wishes: "What everyone wishes for",
  noWishes: "Nobody has a book on their wishlist.",
  nothing: "Nothing of yours at the moment",
  returned: {
    everything: "Everything that came back",
  },
  person: {
    lend: "Lend {{name}} a book",
    delete: "Delete {{name}}",
    exists: "There is already someone called {{name}}",
    renamePress: "{{name}}, rename",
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
