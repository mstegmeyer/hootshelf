const contacts = {
  title: "People",
  explain:
    "People you lend to or borrow from are just names. They do not need an account.",
  none: "Nobody yet.",
  has: "Has {{count}} of your books",
  lentYou: "lent you {{count}}",
  onlyLentYou: "Lent you {{count}}",
  noLoans: "No open loans",
  add: "Add a person",
  addSubmit: "Add",
  name: "Name",
  menu: "More for {{name}}",
  rename: "Rename",
  renameTitle: "Rename {{name}}",
  save: "Save",
  delete: "Delete",
  deleteTitle: "Delete {{name}}?",
  deleteText:
    "Only people without any loans, open or returned, can be deleted.",
  inUse: "{{name}} still appears in loans and cannot be deleted.",
  hasLoans: "There are still loans with this person, open or returned.",
  deleted: "{{name}} deleted",
  exists: "There is already a person with this name.",
  picker: {
    find: "Find or add a person",
    someoneElse: "Someone else…",
    add: "New person “{{name}}”",
    recent: "Latest loans",
    everyone: "Everyone",
    label: "Person",
    newPerson: "New person",
  },
};

export default contacts;

declare module "../types.ts" {
  interface Namespaces {
    contacts: typeof contacts;
  }
}
