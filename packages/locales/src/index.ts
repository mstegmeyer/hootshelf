import deConnect from "./de/connect.ts";
import deDownloads from "./de/downloads.ts";
import deReader from "./de/reader.ts";
import deScan from "./de/scan.ts";
import deShortcuts from "./de/shortcuts.ts";
import deSync from "./de/sync.ts";
import connect from "./en/connect.ts";
import downloads from "./en/downloads.ts";
import reader from "./en/reader.ts";
import scan from "./en/scan.ts";
import shortcuts from "./en/shortcuts.ts";
import sync from "./en/sync.ts";
import { resources as webResources } from "./web.ts";

export type { Namespaces, Translation } from "./types.ts";
export { type Language, languages } from "./web.ts";

export const resources = {
  en: {
    ...webResources.en,
    connect,
    downloads,
    reader,
    scan,
    shortcuts,
    sync,
  },
  de: {
    ...webResources.de,
    connect: deConnect,
    downloads: deDownloads,
    reader: deReader,
    scan: deScan,
    shortcuts: deShortcuts,
    sync: deSync,
  },
};
