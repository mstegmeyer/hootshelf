const settings = {
  title: "Settings",
  groups: {
    you: "You",
    household: "Household",
  },
  pages: {
    account: {
      title: "Account",
      description: "Name and password",
    },
    apps: {
      title: "Apps & e-readers",
      description: "Phone app, KOReader, OPDS",
    },
    importExport: {
      title: "Import & export",
      description: "Reading history, CSV files",
    },
    users: {
      title: "Users",
      description: "Who can sign in",
    },
    genres: {
      title: "Genres",
      description: "Add, rename or delete",
    },
    catalogues: {
      title: "Book catalogues",
      description: "Where book details come from",
    },
    importEbooks: {
      title: "Import e-books",
      description: "From the server's import folder",
    },
  },
};

export default settings;

declare module "../types.ts" {
  interface Namespaces {
    settings: typeof settings;
  }
}
