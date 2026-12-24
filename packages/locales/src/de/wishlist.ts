import type { Translation } from "../types.ts";

export default {
  share: "Wunschliste teilen",
  heading: "Wunschliste von {{name}}",
  dialog: {
    lead: "Wer den Link hat, sieht deine Wunschliste ohne Anmeldung: Cover, Titel, Autoren, deinen Namen und zu jedem Buch einen Kauflink.",
    leadNoBuy:
      "Wer den Link hat, sieht deine Wunschliste ohne Anmeldung: Cover, Titel, Autoren und deinen Namen.",
    surprise:
      "Dort lässt sich ein Buch vormerken, damit es niemand doppelt kauft. Welches, erfährst du nicht. Öffne den Link deshalb nicht selbst: Im Browser siehst du sonst vielleicht, was schon vergeben ist.",
    reachCopy:
      "Außerhalb eures Zuhauses lässt sich der Link nur öffnen, wenn euer Hootshelf aus dem Internet erreichbar ist. Sonst kopiere die Liste als Text.",
    reachSend:
      "Außerhalb eures Zuhauses lässt sich der Link nur öffnen, wenn euer Hootshelf aus dem Internet erreichbar ist. Sonst sende die Liste als Text.",
    homeOnly:
      "Diese Adresse funktioniert offenbar nur zu Hause. Außerhalb eures Netzwerks lässt sie sich nicht öffnen.",
    linkLabel: "Link zu deiner Wunschliste",
    create: "Link erstellen",
    createFailed: "Der Link ließ sich nicht erstellen. Versuch es noch einmal.",
    copyLink: "Link kopieren",
    copyText: "Als Text kopieren",
    sendLink: "Link senden",
    sendText: "Als Text senden",
    message: "Meine Wunschliste: {{url}}",
    linkCopied: "Link kopiert",
    textCopied: "Wunschliste kopiert",
    linkNotCopied:
      "Der Link ließ sich nicht kopieren. Er ist markiert, kopiere ihn selbst.",
    textNotCopied:
      "Die Liste ließ sich nicht kopieren. Sie ist markiert, kopiere sie selbst.",
    notLoaded: "Der Link ließ sich nicht laden.",
    offline:
      "Du bist offline. Verbinde dich mit dem Server, um den Link zu sehen oder zu ändern.",
    switchedOff: "Link abgeschaltet",
    linksOff:
      "Links auf Wunschlisten sind hier abgeschaltet. Du kannst deine Liste weiterhin als Text verschicken, und dein Haushalt sieht sie auf der Seite „Haushalt“.",
  },
  newLink: {
    title: "Neuen Link erstellen?",
    text: "Der alte Link funktioniert dann für niemanden mehr, dem du ihn geschickt hast. Vergebene Bücher bleiben vergeben.",
    action: "Neuen Link erstellen",
  },
  switchOff: {
    title: "Link abschalten?",
    text: "Darüber kann niemand mehr deine Wunschliste öffnen. Vergebene Bücher bleiben für euren Haushalt vergeben.",
    action: "Link abschalten",
  },
  mark: {
    take: "Das schenke ich",
    taken: "Schon vergeben",
    mine: "Das schenkst du",
    free: "Wieder freigeben",
    undo: "Rückgängig",
    takeNamed: "Das schenke ich: {{title}}",
    freeNamed: "Wieder freigeben: {{title}}",
    undoNamed: "Rückgängig: {{title}}",
    buyNamed: "Dieses Buch kaufen: {{title}}",
    marked: "Vorgemerkt. Für andere ist das Buch jetzt vergeben.",
    raced: "Jemand anderes hat das Buch gerade vorgemerkt.",
    notSaved:
      "Nicht gespeichert. Prüf deine Verbindung und versuch es noch einmal.",
  },
  freeConfirm: {
    title: "Buch wieder freigeben?",
    text: "Vielleicht hat „{{title}}“ schon jemand gekauft. Gib es nur frei, wenn du weißt, dass das nicht so ist.",
    keep: "Vergeben lassen",
  },
  page: {
    previewTitle: "Eine Wunschliste",
    short: "Bücher, die {{name}} gern hätte.",
    intro:
      "Bücher, die {{name}} gern hätte. Möchtest du eines verschenken? Wähle zuerst „Das schenke ich“, damit es niemand doppelt kauft. Kaufen kannst du es dann, wo du magst. {{name}} sieht nicht, welche Bücher du aussuchst.",
    buyNote:
      "„Dieses Buch kaufen“ öffnet eine Webseite mit Links zu mehreren Buchshops. Bei Käufen über einige davon erhält der Entwickler eine Provision.",
    own: "Das ist deine eigene Wunschliste, wie andere sie sehen. Was vergeben ist, bleibt dir verborgen.",
    empty: "Zurzeit steht nichts auf der Liste.",
    goneTitle: "Dieser Link funktioniert nicht mehr",
    goneText: "Bitte die Person, die ihn dir geschickt hat, um einen neuen.",
    failedTitle: "Die Wunschliste ließ sich nicht laden",
    failedText: "Prüf deine Verbindung und versuch es noch einmal.",
    tooMany: "Zu viele Versuche. Warte eine Minute und versuch es noch einmal.",
  },
  household: {
    switchLabel: "Haushaltsansicht",
    activity: "Aktivität",
    wishlists: "Wunschlisten",
    hint: "Merk ein Buch vor, das du verschenken willst, damit es niemand doppelt kauft. Die Vormerkungen auf der eigenen Liste sieht niemand.",
    count_one: "{{count}} Buch",
    count_other: "{{count}} Bücher",
    empty: "Niemand sonst im Haushalt hat ein Buch auf der Wunschliste.",
    notLoaded: "Die Wunschlisten ließen sich nicht laden.",
    offline:
      "Du bist offline. Verbinde dich mit dem Server, um zu sehen, was vergeben ist, und Bücher vorzumerken.",
  },
} satisfies Translation<"wishlist">;
