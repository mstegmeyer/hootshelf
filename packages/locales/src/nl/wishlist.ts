import type { Translation } from "../types.ts";

export default {
  share: "Verlanglijst delen",
  heading: "Verlanglijst van {{name}}",
  dialog: {
    lead: "Iedereen met de link ziet je verlanglijst zonder in te loggen: omslagen, titels, auteurs, je naam en bij elk boek een link om het te kopen.",
    leadNoBuy:
      "Iedereen met de link ziet je verlanglijst zonder in te loggen: omslagen, titels, auteurs en je naam.",
    surprise:
      "Bezoekers kunnen een boek reserveren, zodat niemand het dubbel koopt. Jij krijgt niet te zien welk boek. Open de link dus niet zelf: je browser laat misschien zien wat er gereserveerd is.",
    reachCopy:
      "Mensen buiten jullie huis kunnen de link alleen openen als jullie Hootshelf via internet bereikbaar is. Zo niet, kopieer de lijst dan als tekst.",
    reachSend:
      "Mensen buiten jullie huis kunnen de link alleen openen als jullie Hootshelf via internet bereikbaar is. Zo niet, verstuur de lijst dan als tekst.",
    homeOnly:
      "Dit adres lijkt alleen thuis te werken. Buiten jullie netwerk kan niemand het openen.",
    linkLabel: "Link naar je verlanglijst",
    create: "Link maken",
    createFailed: "De link kon niet worden gemaakt. Probeer het opnieuw.",
    copyLink: "Link kopiëren",
    copyText: "Kopiëren als tekst",
    sendLink: "Link versturen",
    sendText: "Versturen als tekst",
    message: "Mijn verlanglijst: {{url}}",
    linkCopied: "Link gekopieerd",
    textCopied: "Verlanglijst gekopieerd",
    linkNotCopied:
      "De link kon niet worden gekopieerd. Hij is geselecteerd, dus je kunt hem zelf kopiëren.",
    textNotCopied:
      "De lijst kon niet worden gekopieerd. Hij is geselecteerd, dus je kunt hem zelf kopiëren.",
    notLoaded: "De link kon niet worden geladen.",
    offline:
      "Je bent offline. Maak verbinding met de server om de link te bekijken of te wijzigen.",
    switchedOff: "Link uitgeschakeld",
    linksOff:
      "Links naar verlanglijsten staan hier uit. Je kunt je lijst nog steeds als tekst versturen, en je huishouden ziet hem op de pagina “Huishouden”.",
  },
  newLink: {
    title: "Nieuwe link maken?",
    text: "De oude link die je hebt verstuurd, werkt dan voor niemand meer. Gereserveerde boeken blijven gereserveerd.",
    action: "Nieuwe link maken",
  },
  switchOff: {
    title: "Link uitschakelen?",
    text: "Niemand kan je verlanglijst er dan nog mee openen. Gereserveerde boeken blijven voor je huishouden gereserveerd.",
    action: "Link uitschakelen",
  },
  mark: {
    take: "Deze geef ik",
    taken: "Gereserveerd",
    mine: "Deze geef jij",
    free: "Weer vrijgeven",
    undo: "Ongedaan maken",
    takeNamed: "Deze geef ik: {{title}}",
    freeNamed: "Weer vrijgeven: {{title}}",
    undoNamed: "Ongedaan maken: {{title}}",
    buyNamed: "Dit boek kopen: {{title}}",
    marked: "Gereserveerd. Anderen zien nu dat dit boek al gekozen is.",
    raced: "Iemand anders heeft dit boek net gereserveerd.",
    notSaved:
      "Niet opgeslagen. Controleer je verbinding en probeer het opnieuw.",
  },
  freeConfirm: {
    title: "Dit boek weer vrijgeven?",
    text: "Misschien heeft iemand “{{title}}” al gekocht. Geef het alleen vrij als je zeker weet dat dat niet zo is.",
    keep: "Gereserveerd laten",
  },
  page: {
    previewTitle: "Een verlanglijst",
    short: "Boeken die {{name}} graag wil hebben.",
    intro:
      "Boeken die {{name}} graag wil hebben. Wil je er een cadeau geven? Kies eerst “Deze geef ik”, zodat niemand anders het ook koopt. Koop het daarna waar je wilt. {{name}} ziet niet welke boeken je kiest.",
    buyNote:
      "“Dit boek kopen” opent een webpagina met links naar meerdere boekwinkels. Bij een aantal daarvan krijgt de ontwikkelaar commissie over je aankoop.",
    own: "Dit is je eigen verlanglijst, zoals anderen die zien. Wat gereserveerd is, blijft voor jou verborgen.",
    empty: "Er staat op dit moment niets op de lijst.",
    goneTitle: "Deze link werkt niet meer",
    goneText: "Vraag degene van wie je de link hebt gekregen om een nieuwe.",
    failedTitle: "De verlanglijst kon niet worden geladen",
    failedText: "Controleer je verbinding en probeer het opnieuw.",
    tooMany: "Te veel pogingen. Wacht een minuut en probeer het opnieuw.",
  },
  household: {
    switchLabel: "Weergave huishouden",
    activity: "Activiteit",
    wishlists: "Verlanglijsten",
    hint: "Reserveer een boek dat je cadeau wilt geven, zodat niemand het dubbel koopt. Op je eigen lijst zie je de reserveringen niet.",
    count_one: "{{count}} boek",
    count_other: "{{count}} boeken",
    empty:
      "Niemand anders in het huishouden heeft een boek op de verlanglijst.",
    notLoaded: "De verlanglijsten konden niet worden geladen.",
    offline:
      "Je bent offline. Maak verbinding met de server om te zien wat gereserveerd is en om een boek te reserveren.",
  },
} satisfies Translation<"wishlist">;
