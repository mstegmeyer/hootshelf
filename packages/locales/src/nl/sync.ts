import type { Translation } from "../types.ts";

export default {
  status: {
    offline: "Offline",
    refreshedToday: "Laatst bijgewerkt: vandaag om {{time}}",
    refreshedOn: "Laatst bijgewerkt: {{date}}",
    tryAgain: "Opnieuw proberen",
    trying: "Nieuwe poging…",
    changeServer: "Serveradres wijzigen",
    changeServerHint: "Als je server een nieuw adres heeft",
    waiting_one: "{{count}} wijziging wacht op verzending",
    waiting_other: "{{count}} wijzigingen wachten op verzending",
    notSent: "Niet verzonden",
    notSentCount_one: "{{count}} wijziging geweigerd door de server",
    notSentCount_other: "{{count}} wijzigingen geweigerd door de server",
    stuck: "Blijft hangen",
    stuckCount_one: "Bij {{count}} wijziging gaat het steeds mis op de server",
    stuckCount_other:
      "Bij {{count}} wijzigingen gaat het steeds mis op de server",
    updateApp: "App bijwerken",
    updateAppHint:
      "De server heeft een nieuwere app nodig om te synchroniseren.",
    updateServer: "Server bijwerken",
    updateServerHint:
      "Deze app heeft een nieuwere server nodig om te synchroniseren.",
  },
  notDeletedBoth: "{{first}} en {{second}}: verwijderen is mislukt. {{reason}}",
  notDeletedMany: "{{number}} verwijderingen zijn mislukt. {{reason}}",
  notSent: {
    title: "Niet verzonden",
    intro:
      "De server heeft deze wijzigingen geweigerd. Ze blijven hier staan tot je ze weggooit.",
    empty: "Niets meer over. Elke wijziging is verzonden of weggegooid.",
    stuck: {
      title: "Blijft hangen",
      intro:
        "Bij deze wijzigingen ging het meerdere keren mis op de server. Latere wijzigingen wachten tot deze zijn verwerkt of tot je ze weggooit.",
      reason:
        "Het ging {{count}} keer achter elkaar mis op de server ({{code}}).",
    },
    refusedTitle: "Geweigerd",
    done: "Klaar",
    discard: "Weggooien",
    discardTitle: "Deze wijziging weggooien?",
    discardMessage:
      "{{change}}\n\nDe wijziging wordt niet verzonden en is niet terug te halen.",
    tryAgain: "Opnieuw proberen",
    madeToday: "Vandaag om {{time}} gemaakt",
    madeOn: "Gemaakt op {{date}}",
    attempts: {
      want: "Op {{date}} gemarkeerd als “Wil ik lezen”",
      reading: "Op {{date}} begonnen met lezen",
      abandoned: "Op {{date}} gestopt met lezen",
      progress: "Op {{date}} pagina {{page}} bereikt",
      finish: "Op {{date}} uitgelezen",
      finishUndated: "Uitgelezen, datum onbekend",
      reopen: "Markering als gelezen ongedaan gemaakt",
      review: "Beoordeling en notitie",
      lend: "Op {{date}} uitgeleend aan {{name}}",
      return: "Op {{date}} gemarkeerd als teruggebracht ({{name}})",
      editLoan: "Uitlening bewerkt ({{name}})",
      pageCount: "Aantal pagina’s gewijzigd in {{count}}",
      remove: "Uit de bibliotheek verwijderd",
      removeWith_one:
        "Samen met {{count}} ander boek uit de bibliotheek verwijderd",
      removeWith_other:
        "Samen met {{count}} andere boeken uit de bibliotheek verwijderd",
      setGoal: "Leesdoel voor {{year}} ingesteld",
      removeGoal: "Leesdoel voor {{year}} verwijderd",
      removeProgress: "Vermelding van {{date}} verwijderd: {{place}}",
      moveCopy: "Verplaatst naar {{place}}",
      clearPlace: "Op “Geen locatie” gezet",
      wantPlace: "Verplaatst op de lijst “Wil ik lezen”",
    },
    reasons: {
      copy_lent: "Iemand anders heeft dit exemplaar intussen uitgeleend.",
      due_before_start:
        "De uiterste datum ligt voor het begin van de uitlening.",
      removeLent_one:
        "Een exemplaar van dit boek is uitgeleend. Je kunt het verwijderen zodra het terug is.",
      removeLent_other:
        "Een exemplaar van een van deze boeken is uitgeleend. Je kunt ze verwijderen zodra het terug is.",
      demo_locked: "Demo-accounts kun je niet wijzigen.",
      depends_on_refused:
        "Deze wijziging bouwde voort op een andere die niet is verzonden.",
      reading_changed:
        "Je leesstatus voor dit boek is intussen gewijzigd, op een ander apparaat of door een wijziging die niet is verzonden.",
      notFound: {
        book: "Het boek staat niet meer in de bibliotheek.",
        copy: "Dit exemplaar staat niet meer in de bibliotheek.",
        loan: "Deze uitlening bestaat niet meer of heeft de server nooit bereikt.",
      },
      conflict: "De wijziging past niet meer bij wat er op de server staat.",
      badRequest: {
        pages: "Het boek heeft nu minder pagina’s.",
        pageCount:
          "Iemand heeft een pagina ingevoerd die voorbij dit aantal ligt.",
        person: "De persoon is intussen verwijderd.",
        returnDate: "De uitlening begint nu na deze datum.",
        place: "De locatie is intussen verwijderd.",
        other: "De server heeft de gegevens niet geaccepteerd.",
      },
      other: "De server heeft de wijziging niet geaccepteerd ({{code}}).",
    },
  },
  signOut: {
    title: "{{name}} uitloggen?",
    message:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat. Als je weer inlogt, wordt de bibliotheek opnieuw gedownload.",
    messageUnsent_one:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat, samen met {{count}} wijziging die nog niet is verzonden. Die gaat verloren.",
    messageUnsent_other:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat, samen met {{count}} wijzigingen die nog niet zijn verzonden. Die gaan verloren.",
    messageToAdd_one:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat, samen met {{count}} boek op de lijst “Toe te voegen”. Dat gaat verloren.",
    messageToAdd_other:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat, samen met {{count}} boeken op de lijst “Toe te voegen”. Die gaan verloren.",
    messageUnsentAndToAdd:
      "Hiermee verwijder je de bibliotheek en de gedownloade e-books van dit apparaat, samen met wijzigingen die nog niet zijn verzonden ({{changes}}) en boeken op de lijst “Toe te voegen” ({{toAdd}}). Die gaan verloren.",
    checks_one: "De lopende controle wordt ook gewist.",
    checks_other: "De lopende controles worden ook gewist.",
  },
  expired: "Je sessie is verlopen.",
  waitingMark: "Wacht op verzending",
  loading: "Je bibliotheek wordt geladen…",
  notLoaded:
    "Je bibliotheek kon niet worden geladen. Hootshelf kan de server op {{address}} niet bereiken.",
  tryAgain: "Opnieuw proberen",
  needsServer: "Hiervoor is verbinding met de server nodig.",
} satisfies Translation<"sync">;
