import deConnect from "./de/connect.ts";
import deDownloads from "./de/downloads.ts";
import deFind from "./de/find.ts";
import deJournal from "./de/journal.ts";
import dePhonePeople from "./de/phone-people.ts";
import dePlaces from "./de/places.ts";
import deReader from "./de/reader.ts";
import deScan from "./de/scan.ts";
import deServer from "./de/server.ts";
import deShare from "./de/share.ts";
import deShelfCheck from "./de/shelf-check.ts";
import deShortcuts from "./de/shortcuts.ts";
import deSync from "./de/sync.ts";
import deToday from "./de/today.ts";
import deWidget from "./de/widget.ts";
import deYou from "./de/you.ts";
import connect from "./en/connect.ts";
import downloads from "./en/downloads.ts";
import find from "./en/find.ts";
import journal from "./en/journal.ts";
import phonePeople from "./en/phone-people.ts";
import places from "./en/places.ts";
import reader from "./en/reader.ts";
import scan from "./en/scan.ts";
import server from "./en/server.ts";
import share from "./en/share.ts";
import shelfCheck from "./en/shelf-check.ts";
import shortcuts from "./en/shortcuts.ts";
import sync from "./en/sync.ts";
import today from "./en/today.ts";
import widget from "./en/widget.ts";
import you from "./en/you.ts";
import esConnect from "./es/connect.ts";
import esDownloads from "./es/downloads.ts";
import esFind from "./es/find.ts";
import esJournal from "./es/journal.ts";
import esPhonePeople from "./es/phone-people.ts";
import esPlaces from "./es/places.ts";
import esReader from "./es/reader.ts";
import esScan from "./es/scan.ts";
import esServer from "./es/server.ts";
import esShare from "./es/share.ts";
import esShelfCheck from "./es/shelf-check.ts";
import esShortcuts from "./es/shortcuts.ts";
import esSync from "./es/sync.ts";
import esToday from "./es/today.ts";
import esWidget from "./es/widget.ts";
import esYou from "./es/you.ts";
import frConnect from "./fr/connect.ts";
import frDownloads from "./fr/downloads.ts";
import frFind from "./fr/find.ts";
import frJournal from "./fr/journal.ts";
import frPhonePeople from "./fr/phone-people.ts";
import frPlaces from "./fr/places.ts";
import frReader from "./fr/reader.ts";
import frScan from "./fr/scan.ts";
import frServer from "./fr/server.ts";
import frShare from "./fr/share.ts";
import frShelfCheck from "./fr/shelf-check.ts";
import frShortcuts from "./fr/shortcuts.ts";
import frSync from "./fr/sync.ts";
import frToday from "./fr/today.ts";
import frWidget from "./fr/widget.ts";
import frYou from "./fr/you.ts";
import itConnect from "./it/connect.ts";
import itDownloads from "./it/downloads.ts";
import itFind from "./it/find.ts";
import itJournal from "./it/journal.ts";
import itPhonePeople from "./it/phone-people.ts";
import itPlaces from "./it/places.ts";
import itReader from "./it/reader.ts";
import itScan from "./it/scan.ts";
import itServer from "./it/server.ts";
import itShare from "./it/share.ts";
import itShelfCheck from "./it/shelf-check.ts";
import itShortcuts from "./it/shortcuts.ts";
import itSync from "./it/sync.ts";
import itToday from "./it/today.ts";
import itWidget from "./it/widget.ts";
import itYou from "./it/you.ts";
import nlConnect from "./nl/connect.ts";
import nlDownloads from "./nl/downloads.ts";
import nlFind from "./nl/find.ts";
import nlJournal from "./nl/journal.ts";
import nlPhonePeople from "./nl/phone-people.ts";
import nlPlaces from "./nl/places.ts";
import nlReader from "./nl/reader.ts";
import nlScan from "./nl/scan.ts";
import nlServer from "./nl/server.ts";
import nlShare from "./nl/share.ts";
import nlShelfCheck from "./nl/shelf-check.ts";
import nlShortcuts from "./nl/shortcuts.ts";
import nlSync from "./nl/sync.ts";
import nlToday from "./nl/today.ts";
import nlWidget from "./nl/widget.ts";
import nlYou from "./nl/you.ts";
import { resources as webResources } from "./web.ts";

export type { Namespaces, Translation } from "./types.ts";
export { isLanguage, type Language, languages } from "./web.ts";

export const resources = {
  en: {
    ...webResources.en,
    connect,
    downloads,
    find,
    journal,
    "phone-people": phonePeople,
    places,
    reader,
    scan,
    server,
    share,
    "shelf-check": shelfCheck,
    shortcuts,
    sync,
    today,
    widget,
    you,
  },
  de: {
    ...webResources.de,
    connect: deConnect,
    downloads: deDownloads,
    find: deFind,
    journal: deJournal,
    "phone-people": dePhonePeople,
    places: dePlaces,
    reader: deReader,
    scan: deScan,
    server: deServer,
    share: deShare,
    "shelf-check": deShelfCheck,
    shortcuts: deShortcuts,
    sync: deSync,
    today: deToday,
    widget: deWidget,
    you: deYou,
  },
  fr: {
    ...webResources.fr,
    connect: frConnect,
    downloads: frDownloads,
    find: frFind,
    journal: frJournal,
    "phone-people": frPhonePeople,
    places: frPlaces,
    reader: frReader,
    scan: frScan,
    server: frServer,
    share: frShare,
    "shelf-check": frShelfCheck,
    shortcuts: frShortcuts,
    sync: frSync,
    today: frToday,
    widget: frWidget,
    you: frYou,
  },
  es: {
    ...webResources.es,
    connect: esConnect,
    downloads: esDownloads,
    find: esFind,
    journal: esJournal,
    "phone-people": esPhonePeople,
    places: esPlaces,
    reader: esReader,
    scan: esScan,
    server: esServer,
    share: esShare,
    "shelf-check": esShelfCheck,
    shortcuts: esShortcuts,
    sync: esSync,
    today: esToday,
    widget: esWidget,
    you: esYou,
  },
  it: {
    ...webResources.it,
    connect: itConnect,
    downloads: itDownloads,
    find: itFind,
    journal: itJournal,
    "phone-people": itPhonePeople,
    places: itPlaces,
    reader: itReader,
    scan: itScan,
    server: itServer,
    share: itShare,
    "shelf-check": itShelfCheck,
    shortcuts: itShortcuts,
    sync: itSync,
    today: itToday,
    widget: itWidget,
    you: itYou,
  },
  nl: {
    ...webResources.nl,
    connect: nlConnect,
    downloads: nlDownloads,
    find: nlFind,
    journal: nlJournal,
    "phone-people": nlPhonePeople,
    places: nlPlaces,
    reader: nlReader,
    scan: nlScan,
    server: nlServer,
    share: nlShare,
    "shelf-check": nlShelfCheck,
    shortcuts: nlShortcuts,
    sync: nlSync,
    today: nlToday,
    widget: nlWidget,
    you: nlYou,
  },
};
