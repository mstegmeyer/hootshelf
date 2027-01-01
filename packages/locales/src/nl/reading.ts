import type { Translation } from "../types.ts";

export default {
  title: "Lezen",
  subtitle_one: "{{name}} · {{count}} boek uitgelezen in {{year}}",
  subtitle_other: "{{name}} · {{count}} boeken uitgelezen in {{year}}",
  statuses: {
    want: "Wil ik lezen",
    reading: "Aan het lezen",
    read: "Gelezen",
    abandoned: "Gestopt",
  },
  page: "Pagina {{page}}",
  pageOf: "Pagina {{page}} van {{total}}",
  timeOf: "{{time}} van {{total}}",
  percent: "{{percent}}%",
  notInLibrary: "Niet in de bibliotheek",
  borrowedFrom: "Geleend van {{name}}",
  showAll: "Alles tonen",
  showLess: "Minder tonen",
  loadMore: "Meer laden",
  movedToast: {
    page: "“{{title}}” staat op pagina {{page}}",
    time: "“{{title}}” staat op {{time}}",
  },
  finishedToast: {
    marked: "“{{title}}” gemarkeerd als gelezen",
    markedOnly: "“{{title}}” gemarkeerd als gelezen. {{reason}}",
    undo: "Ongedaan maken",
    rate: "Beoordelen",
  },
  abandonedToast: {
    marked: "Gestopt met “{{title}}”",
  },
  notSavedToast: {
    message:
      "Niet opgeslagen voor “{{title}}”: {{place}}. Een vermelding van vandaag is verder.",
    openBook: "Boek openen",
  },
  format: {
    question: "Hoe heb je het gelezen?",
    readAs: "Gelezen als",
  },
  review: {
    title: "Beoordeling, notitie, uitvoering en datums",
    rating: "Jouw beoordeling",
    stars: "{{rating}} van 5 sterren",
    note: "Notitie",
    noteAndDates: "Notitie, uitvoering en datums",
    dateUnknown: "Datum onbekend",
    visible:
      "Je beoordeling en notitie zijn zichtbaar voor iedereen in het huishouden.",
  },
  book: {
    title: "Lezen",
    notSet: "Niet ingesteld",
    status: "Leesstatus",
    clear: "Status wissen",
    cleared: "Status gewist",
    statusOf: "Je status van “{{title}}”",
    more: "Meer over je leesstatus",
    wantSince: "Op je lijst sinds {{date}}",
    updateProgress: "Bijwerken",
    started: "Begonnen op {{date}}",
    startedUndated: "Begindatum onbekend",
    finishedOn: "Uitgelezen op {{date}}",
    finishedUndated: "Uitgelezen, datum onbekend",
    startedEndUnknown: "Begonnen op {{date}}, einddatum onbekend",
    notFinished: "Nog niet uit",
    notFinishedTitle: "Nog niet uit?",
    notFinishedText:
      "Hiermee verwijder je je beoordeling, je notitie en de einddatum.",
    notFinishedDone: "Staat weer op “Aan het lezen”",
    stoppedOn: "Gestopt op {{date}}",
    sinceDay: "Sinds {{date}}",
    sinceToday: "Vandaag begonnen",
    stoppedToday:
      "Vandaag gestopt. Het blijft in je dagboek en je kunt het weer oppakken.",
    noProgress: "Nog geen voortgang ingevoerd",
    history_one: "Al één keer eerder gelezen",
    history_other: "Al {{count}} keer eerder gelezen",
    historyFinished: ", uitgelezen in {{month}}",
  },
  buy: {
    link: "Dit boek kopen",
    note: "Opent een webpagina met links naar meerdere boekwinkels. Bij een aantal daarvan krijgt de ontwikkelaar commissie over je aankoop.",
    url: "https://hootshelf.com/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Huishouden",
    readOn: "Uitgelezen in {{month}}",
    readingSince: "Aan het lezen sinds {{date}}",
    readingNow: "Nu aan het lezen",
    empty: "Nog geen leesactiviteit in het huishouden.",
    showMore: "Meer tonen",
    activity: {
      started: "{{name}} is begonnen in <1>{{title}}</1>",
      finished: "{{name}} heeft <1>{{title}}</1> uitgelezen",
      abandoned: "{{name}} is gestopt met <1>{{title}}</1>",
      added: "{{name}} heeft <1>{{title}}</1> toegevoegd",
      addedTwo:
        "{{name}} heeft <1>{{first}}</1> en <2>{{second}}</2> toegevoegd",
      addedMany_one:
        "{{name}} heeft <1>{{first}}</1>, <2>{{second}}</2> en nog {{count}} boek toegevoegd",
      addedMany_other:
        "{{name}} heeft <1>{{first}}</1>, <2>{{second}}</2> en nog {{count}} boeken toegevoegd",
      ownStarted: "Je bent begonnen in <1>{{title}}</1>",
      ownFinished: "Je hebt <1>{{title}}</1> uitgelezen",
      ownAbandoned: "Je bent gestopt met <1>{{title}}</1>",
      ownAdded: "Je hebt <1>{{title}}</1> toegevoegd",
      ownAddedTwo: "Je hebt <1>{{first}}</1> en <2>{{second}}</2> toegevoegd",
      ownAddedMany_one:
        "Je hebt <1>{{first}}</1>, <2>{{second}}</2> en nog {{count}} boek toegevoegd",
      ownAddedMany_other:
        "Je hebt <1>{{first}}</1>, <2>{{second}}</2> en nog {{count}} boeken toegevoegd",
    },
  },
  progress: {
    title: "Voortgang bijwerken",
    page: "Ik ben op pagina",
    of: "van {{total}}",
    totalPages: "Aantal pagina’s",
    totalPagesHint:
      "Bij dit boek is nog geen aantal pagina’s bekend; het wordt bij het boek opgeslagen.",
    percent: "{{percent}}%",
    unit: "Invoeren als",
    unitPage: "Pagina",
    unitTime: "Tijd",
    time: "Geluisterd tot",
    sinceTime: "{{amount}} sinds de vorige keer",
    since_one: "{{count}} pagina sinds de vorige keer",
    since_other: "{{count}} pagina’s sinds de vorige keer",
    beyondLastPage_one:
      "Dit boek heeft {{count}} pagina. Heeft jouw editie er meer, wijzig dan het aantal pagina’s bij “Gegevens bewerken”.",
    beyondLastPage_other:
      "Dit boek heeft {{count}} pagina’s. Heeft jouw editie er meer, wijzig dan het aantal pagina’s bij “Gegevens bewerken”.",
    date: "Gelezen op",
    finished: "Ik heb het boek uit",
    outranked:
      "{{place}} op {{date}} blijft je voortgang, omdat die vermelding later of verder is. Verwijder die hieronder als je minder wilt invoeren.",
    entries: "Tot nu toe ingevoerd",
    entriesHint: "Verwijder een verkeerde vermelding en voer dan de juiste in.",
    entryCount_one: "{{count}} vermelding",
    entryCount_other: "{{count}} vermeldingen",
    removeEntry: "{{place}} op {{date}} verwijderen",
    entryRemoved: "{{place}} verwijderd",
  },
  finishDate: {
    date: "Uitgelezen op",
  },
  refused: {
    notReading: "Je leest dit boek niet meer.",
    beyondLastPage_one:
      "Het boek heeft maar {{count}} pagina. Heeft jouw editie er meer, wijzig dan het aantal pagina’s bij “Gegevens bewerken”.",
    beyondLastPage_other:
      "Het boek heeft maar {{count}} pagina’s. Heeft jouw editie er meer, wijzig dan het aantal pagina’s bij “Gegevens bewerken”.",
    finished: "Met een boek dat je uit hebt, kun je niet stoppen.",
    beyondEnd: "Het luisterboek duurt maar {{total}}.",
    invalid: "Controleer de paginanummers.",
    notFinished: "Het boek is niet meer gemarkeerd als gelezen.",
    endsBeforeStart: "De einddatum kan niet voor de begindatum liggen.",
  },
  tabs: {
    label: "Leeslijsten",
    reading: "Bezig",
    want: "Wil ik lezen",
    finished: "Uitgelezen",
    abandoned: "Gestopt",
  },
  current: {
    title: "Nu aan het lezen",
  },
  want: {
    title: "Wil ik lezen",
    borrowed: "Geleend",
    empty: "Niets op je lijst is binnen handbereik.",
    menu: "Meer voor {{title}}",
  },
  wishlist: {
    title: "Verlanglijst",
    empty: "Je verlanglijst is leeg.",
  },
  finished: {
    title: "Uitgelezen",
    undated: "Zonder datum",
    inLibrary: "In de bibliotheek",
    empty: "Geen boeken uitgelezen in {{year}}.",
  },
  abandoned: {
    title: "Gestopt",
    stopped: "Gestopt",
    pickUp: "Weer oppakken",
  },
  changeEntry: "Je vermelding wijzigen",
} satisfies Translation<"reading">;
