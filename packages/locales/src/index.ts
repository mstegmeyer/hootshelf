import deConnect from "./de/connect.ts";
import deDownloads from "./de/downloads.ts";
import deReader from "./de/reader.ts";
import deScan from "./de/scan.ts";
import deShare from "./de/share.ts";
import deShelfCheck from "./de/shelf-check.ts";
import deShortcuts from "./de/shortcuts.ts";
import deSync from "./de/sync.ts";
import deWidget from "./de/widget.ts";
import connect from "./en/connect.ts";
import downloads from "./en/downloads.ts";
import reader from "./en/reader.ts";
import scan from "./en/scan.ts";
import share from "./en/share.ts";
import shelfCheck from "./en/shelf-check.ts";
import shortcuts from "./en/shortcuts.ts";
import sync from "./en/sync.ts";
import widget from "./en/widget.ts";
import esConnect from "./es/connect.ts";
import esDownloads from "./es/downloads.ts";
import esReader from "./es/reader.ts";
import esScan from "./es/scan.ts";
import esShare from "./es/share.ts";
import esShelfCheck from "./es/shelf-check.ts";
import esShortcuts from "./es/shortcuts.ts";
import esSync from "./es/sync.ts";
import esWidget from "./es/widget.ts";
import frConnect from "./fr/connect.ts";
import frDownloads from "./fr/downloads.ts";
import frReader from "./fr/reader.ts";
import frScan from "./fr/scan.ts";
import frShare from "./fr/share.ts";
import frShelfCheck from "./fr/shelf-check.ts";
import frShortcuts from "./fr/shortcuts.ts";
import frSync from "./fr/sync.ts";
import frWidget from "./fr/widget.ts";
import itConnect from "./it/connect.ts";
import itDownloads from "./it/downloads.ts";
import itReader from "./it/reader.ts";
import itScan from "./it/scan.ts";
import itShare from "./it/share.ts";
import itShelfCheck from "./it/shelf-check.ts";
import itShortcuts from "./it/shortcuts.ts";
import itSync from "./it/sync.ts";
import itWidget from "./it/widget.ts";
import nlConnect from "./nl/connect.ts";
import nlDownloads from "./nl/downloads.ts";
import nlReader from "./nl/reader.ts";
import nlScan from "./nl/scan.ts";
import nlShare from "./nl/share.ts";
import nlShelfCheck from "./nl/shelf-check.ts";
import nlShortcuts from "./nl/shortcuts.ts";
import nlSync from "./nl/sync.ts";
import nlWidget from "./nl/widget.ts";
import { resources as webResources } from "./web.ts";

export type { Namespaces, Translation } from "./types.ts";
export { isLanguage, type Language, languages } from "./web.ts";

export const resources = {
  en: {
    ...webResources.en,
    connect,
    downloads,
    reader,
    scan,
    share,
    "shelf-check": shelfCheck,
    shortcuts,
    sync,
    widget,
  },
  de: {
    ...webResources.de,
    connect: deConnect,
    downloads: deDownloads,
    reader: deReader,
    scan: deScan,
    share: deShare,
    "shelf-check": deShelfCheck,
    shortcuts: deShortcuts,
    sync: deSync,
    widget: deWidget,
  },
  fr: {
    ...webResources.fr,
    connect: frConnect,
    downloads: frDownloads,
    reader: frReader,
    scan: frScan,
    share: frShare,
    "shelf-check": frShelfCheck,
    shortcuts: frShortcuts,
    sync: frSync,
    widget: frWidget,
  },
  es: {
    ...webResources.es,
    connect: esConnect,
    downloads: esDownloads,
    reader: esReader,
    scan: esScan,
    share: esShare,
    "shelf-check": esShelfCheck,
    shortcuts: esShortcuts,
    sync: esSync,
    widget: esWidget,
  },
  it: {
    ...webResources.it,
    connect: itConnect,
    downloads: itDownloads,
    reader: itReader,
    scan: itScan,
    share: itShare,
    "shelf-check": itShelfCheck,
    shortcuts: itShortcuts,
    sync: itSync,
    widget: itWidget,
  },
  nl: {
    ...webResources.nl,
    connect: nlConnect,
    downloads: nlDownloads,
    reader: nlReader,
    scan: nlScan,
    share: nlShare,
    "shelf-check": nlShelfCheck,
    shortcuts: nlShortcuts,
    sync: nlSync,
    widget: nlWidget,
  },
};
