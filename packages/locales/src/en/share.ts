const share = {
  title: "Add shared book",
  checkingLink: "Checking the link…",
  isbnNotFound: "None of the catalogues knows ISBN {{isbn}}.",
  nothingUsable: "Nothing in what was shared looks like a book or link.",
  offlineNoIsbn:
    "This link has no ISBN. Connect to the server to look it up, or share it again once you are back online.",
  offlineKeep: "Keep for later",
};

export default share;

declare module "../types.ts" {
  interface Namespaces {
    share: typeof share;
  }
}
