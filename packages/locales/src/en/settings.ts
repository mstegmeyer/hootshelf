const settings = {
  title: "Settings",
  groups: {
    you: "You",
    household: "Household",
  },
  pages: {
    account: {
      title: "Account",
      description: "Name, language and password",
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
    sharing: {
      title: "Sharing",
      description: "Links to wishlists",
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
  sharing: {
    subtitle: "What people without an account can open",
    demoNotice: "Sharing settings cannot be changed in the demo.",
    wishlists: "Wishlist links",
    wishlistsLabel: "Let people without an account open wishlists",
    wishlistsNote:
      "Everyone in the household can then send a link to their wishlist. This needs a server that can be reached from outside your home.",
    wishlistsOff:
      "While this is off, links already sent stop working and “Share wishlist” offers the list as text. Turning it on again brings the same links back. Within the household, wishlists are always visible.",
  },
};

export default settings;

declare module "../types.ts" {
  interface Namespaces {
    settings: typeof settings;
  }
}
