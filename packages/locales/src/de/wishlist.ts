import type { Translation } from "../types.ts";

export default {
  share: "Wunschliste teilen",
  heading: "Wunschliste von {{name}}",
  dialog: {
    lead: "Wer den Link hat, sieht deine Wunschliste ohne Anmeldung.",
    surprise:
      "Andere können vormerken, was sie kaufen. Was, erfährst du nicht, also öffne den Link nicht selbst.",
    homeOnly:
      "Diese Adresse funktioniert offenbar nur zu Hause. Außerhalb eures Netzwerks lässt sie sich nicht öffnen.",
    linkLabel: "Link zu deiner Wunschliste",
    create: "Link erstellen",
    createFailed: "Der Link ließ sich nicht erstellen. Versuch es noch einmal.",
    copyText: "Als Text kopieren",
    sendText: "Als Text senden",
    message: "Meine Wunschliste: {{url}}",
    linkNotCopied:
      "Der Link ließ sich nicht kopieren. Er ist markiert, kopiere ihn selbst.",
    textNotCopied:
      "Die Liste ließ sich nicht kopieren. Sie ist markiert, kopiere sie selbst.",
    notLoaded: "Der Link ließ sich nicht laden.",
    switchedOff: "Link abgeschaltet",
    offline:
      "Du bist offline. Verbinde dich mit dem Server, um den Link zu sehen oder zu ändern.",
    goingOff: "Dein Link wird gleich abgeschaltet",
    notSwitchedOff:
      "Der Link zu deiner Wunschliste konnte nicht abgeschaltet werden. {{reason}}",
    linksOff:
      "Links auf Wunschlisten sind hier abgeschaltet. Du kannst deine Liste weiterhin als Text verschicken, und dein Haushalt sieht sie in Hootshelf.",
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
  preview: {
    open: "Für alle mit dem Link offen",
    openHint: "Sie brauchen kein Konto.",
    surprise:
      "Du siehst nicht, was andere markiert haben. Öffne den Link am besten nicht selbst.",
    between: "Was vergeben ist, bleibt unter den anderen.",
    closed: "Jetzt kann es niemand öffnen.",
    find: "Such dir ein Buch zum Wünschen",
    menu: "Mehr zur Wunschliste",
    share: "Liste teilen",
    copy: "Kopieren",
    copied: "Kopiert",
    send: "Senden",
    made: "Neuer Link",
    loading: "Wird geladen …",
    newAddress: "Schaltest du ihn wieder ein, bekommt er eine neue Adresse.",
    isNew: "Das ist der neue Link.",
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
