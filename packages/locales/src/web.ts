import deAccount from "./de/account.ts";
import deAudiobooks from "./de/audiobooks.ts";
import deAuth from "./de/auth.ts";
import deBooks from "./de/books.ts";
import deCatalogues from "./de/catalogues.ts";
import deCommon from "./de/common.ts";
import deContacts from "./de/contacts.ts";
import deDemo from "./de/demo.ts";
import deExport from "./de/export.ts";
import deGenres from "./de/genres.ts";
import deImports from "./de/imports.ts";
import deLibrary from "./de/library.ts";
import deLoans from "./de/loans.ts";
import deLocations from "./de/locations.ts";
import deMarks from "./de/marks.ts";
import deOnboarding from "./de/onboarding.ts";
import deReader from "./de/reader.ts";
import deReading from "./de/reading.ts";
import deSeries from "./de/series.ts";
import deSettings from "./de/settings.ts";
import deStatistics from "./de/statistics.ts";
import deSupport from "./de/support.ts";
import deUploads from "./de/uploads.ts";
import deUsers from "./de/users.ts";
import deWishlist from "./de/wishlist.ts";
import account from "./en/account.ts";
import audiobooks from "./en/audiobooks.ts";
import auth from "./en/auth.ts";
import books from "./en/books.ts";
import catalogues from "./en/catalogues.ts";
import common from "./en/common.ts";
import contacts from "./en/contacts.ts";
import demo from "./en/demo.ts";
import exportStrings from "./en/export.ts";
import genres from "./en/genres.ts";
import imports from "./en/imports.ts";
import library from "./en/library.ts";
import loans from "./en/loans.ts";
import locations from "./en/locations.ts";
import marks from "./en/marks.ts";
import onboarding from "./en/onboarding.ts";
import reader from "./en/reader.ts";
import reading from "./en/reading.ts";
import series from "./en/series.ts";
import settings from "./en/settings.ts";
import statistics from "./en/statistics.ts";
import support from "./en/support.ts";
import uploads from "./en/uploads.ts";
import users from "./en/users.ts";
import wishlist from "./en/wishlist.ts";

export type { Namespaces, Translation } from "./types.ts";

export const languages = { en: "English", de: "Deutsch" } as const;
export type Language = keyof typeof languages;

export const resources = {
  en: {
    account,
    audiobooks,
    auth,
    books,
    catalogues,
    common,
    contacts,
    demo,
    export: exportStrings,
    genres,
    imports,
    library,
    loans,
    locations,
    marks,
    onboarding,
    reader,
    reading,
    series,
    settings,
    statistics,
    support,
    uploads,
    users,
    wishlist,
  },
  de: {
    account: deAccount,
    audiobooks: deAudiobooks,
    auth: deAuth,
    books: deBooks,
    catalogues: deCatalogues,
    common: deCommon,
    contacts: deContacts,
    demo: deDemo,
    export: deExport,
    genres: deGenres,
    imports: deImports,
    library: deLibrary,
    loans: deLoans,
    locations: deLocations,
    marks: deMarks,
    onboarding: deOnboarding,
    reader: deReader,
    reading: deReading,
    series: deSeries,
    settings: deSettings,
    statistics: deStatistics,
    support: deSupport,
    uploads: deUploads,
    users: deUsers,
    wishlist: deWishlist,
  },
};
