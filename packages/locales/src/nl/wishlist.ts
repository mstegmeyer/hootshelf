import type { Translation } from "../types.ts";

export default {
  share: "Verlanglijst delen",
  heading: "Verlanglijst van {{name}}",
  dialog: {
    lead: "Iedereen met de link ziet je verlanglijst zonder in te loggen.",
    surprise:
      "Anderen kunnen reserveren wat ze kopen. Jij krijgt niet te zien wat, dus open de link niet zelf.",
    homeOnly:
      "Dit adres lijkt alleen thuis te werken. Buiten jullie netwerk kan niemand het openen.",
    linkLabel: "Link naar je verlanglijst",
    create: "Link maken",
    createFailed: "De link kon niet worden gemaakt. Probeer het opnieuw.",
    copyText: "Kopiëren als tekst",
    sendText: "Versturen als tekst",
    message: "Mijn verlanglijst: {{url}}",
    linkNotCopied:
      "De link kon niet worden gekopieerd. Hij is geselecteerd, dus je kunt hem zelf kopiëren.",
    textNotCopied:
      "De lijst kon niet worden gekopieerd. Hij is geselecteerd, dus je kunt hem zelf kopiëren.",
    notLoaded: "De link kon niet worden geladen.",
    switchedOff: "Link uitgeschakeld",
    offline:
      "Je bent offline. Maak verbinding met de server om de link te bekijken of te wijzigen.",
    goingOff: "Je link wordt zo uitgeschakeld",
    notSwitchedOff:
      "De link naar je verlanglijst kon niet worden uitgeschakeld. {{reason}}",
    linksOff:
      "Links naar verlanglijsten staan hier uit. Je kunt je lijst nog steeds als tekst versturen, en je huishouden ziet hem in Hootshelf.",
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
  preview: {
    open: "Open voor iedereen met de link",
    openHint: "Ze hebben geen account nodig.",
    surprise:
      "Je ziet niet wat anderen hebben gemarkeerd. Open de link liever niet zelf.",
    between: "Wat al vergeven is, blijft tussen de anderen.",
    closed: "Nu kan niemand hem openen.",
    find: "Zoek een boek om te wensen",
    menu: "Meer voor de verlanglijst",
    share: "Lijst delen",
    copy: "Kopiëren",
    copied: "Gekopieerd",
    send: "Versturen",
    made: "Nieuwe link",
    loading: "Laden…",
    newAddress: "Zet je hem weer aan, dan krijgt hij een nieuw adres.",
    isNew: "Dit is de nieuwe link.",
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
      "Boeken die {{name}} graag wil hebben. Wil je er één cadeau geven? Kies eerst “Deze geef ik”, zodat niemand anders het ook koopt. Koop het daarna waar je wilt. {{name}} ziet niet welke boeken je kiest.",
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
