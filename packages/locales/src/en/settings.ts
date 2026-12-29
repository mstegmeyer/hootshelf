const settings = {
  title: "Settings",
  groups: {
    you: "You",
    household: "Household",
    about: "About Hootshelf",
  },
  pages: {
    account: {
      title: "Account",
      description: "Name, language and password",
    },
    apps: {
      title: "Apps & e-readers",
      description: "Phone app, KOReader, OPDS, assistants",
    },
    listening: {
      title: "Listening",
      description: "Speed, skip buttons and pauses",
    },
    importExport: {
      title: "Import & export",
      description: "Reading history, CSV files",
    },
    users: {
      title: "Users",
      description: "Who can sign in, wishlist links",
    },
    genres: {
      title: "Genres",
      description: "Add, rename or delete",
    },
    catalogues: {
      title: "Book catalogues",
      description: "Where book details come from",
    },
    files: {
      title: "Files & folders",
      description: "Names of stored books",
    },
    openSource: {
      title: "Open-source software",
      description: "What Hootshelf is built with",
    },
  },
};

export default settings;

declare module "../types.ts" {
  interface Namespaces {
    settings: typeof settings;
  }
}
