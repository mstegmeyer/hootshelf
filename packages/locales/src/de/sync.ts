import type { Translation } from "../types.ts";

export default {
  status: {
    offline: "Offline",
    refreshedToday: "Zuletzt aktualisiert heute um {{time}}",
    refreshedOn: "Zuletzt aktualisiert am {{date}}",
    tryAgain: "Erneut versuchen",
    trying: "Versuche es…",
    changeServer: "Serveradresse ändern",
    changeServerHint: "Falls dein Server eine neue Adresse hat",
    waiting_one: "{{count}} Änderung wird noch gesendet",
    waiting_other: "{{count}} Änderungen werden noch gesendet",
    notSent: "Nicht gesendet",
    notSentCount_one: "{{count}} Änderung, die der Server abgelehnt hat",
    notSentCount_other: "{{count}} Änderungen, die der Server abgelehnt hat",
    stuck: "Kommt nicht durch",
    stuckCount_one: "Der Server scheitert wiederholt an {{count}} Änderung",
    stuckCount_other: "Der Server scheitert wiederholt an {{count}} Änderungen",
    updateApp: "App aktualisieren",
    updateAppHint: "Der Server braucht zum Abgleichen eine neuere App.",
    updateServer: "Server aktualisieren",
    updateServerHint: "Diese App braucht zum Abgleichen einen neueren Server.",
  },
  notDeletedBoth:
    "{{first}} und {{second}}: Löschen fehlgeschlagen. {{reason}}",
  notDeletedMany: "{{number}} Löschungen sind fehlgeschlagen. {{reason}}",
  notSent: {
    title: "Nicht gesendet",
    intro:
      "Der Server hat diese Änderungen abgelehnt. Sie bleiben hier, bis du sie verwirfst.",
    empty: "Nichts mehr übrig. Jede Änderung wurde gesendet oder verworfen.",
    stuck: {
      title: "Kommt nicht durch",
      intro:
        "Der Server ist an diesen Änderungen mehrmals gescheitert. Die Änderungen danach warten, bis sie durchkommen oder du sie verwirfst.",
      reason:
        "Der Server ist {{count}}-mal hintereinander gescheitert ({{code}}).",
    },
    refusedTitle: "Abgelehnt",
    done: "Fertig",
    discard: "Verwerfen",
    discardTitle: "Diese Änderung verwerfen?",
    discardMessage:
      "{{change}}\n\nSie wird nicht gesendet und lässt sich nicht zurückholen.",
    tryAgain: "Erneut versuchen",
    madeToday: "Erstellt heute um {{time}}",
    madeOn: "Erstellt am {{date}}",
    attempts: {
      want: "Am {{date}} als „Will ich lesen“ markiert",
      reading: "Am {{date}} mit dem Lesen begonnen",
      abandoned: "Am {{date}} abgebrochen",
      progress: "Am {{date}} Seite {{page}} erreicht",
      finish: "Am {{date}} beendet",
      finishUndated: "Beendet, Datum unbekannt",
      reopen: "Als gelesen markieren rückgängig gemacht",
      review: "Bewertung und Notiz",
      lend: "Am {{date}} an {{name}} verliehen",
      return: "Am {{date}} als zurückgegeben markiert, Ausleihe mit {{name}}",
      editLoan: "Ausleihe mit {{name}} bearbeitet",
      pageCount: "Seitenzahl auf {{count}} gesetzt",
      remove: "Aus der Bibliothek entfernt",
      removeWith_one:
        "Zusammen mit {{count}} weiteren Buch aus der Bibliothek entfernt",
      removeWith_other:
        "Zusammen mit {{count}} weiteren Büchern aus der Bibliothek entfernt",
      setGoal: "Leseziel für {{year}} festgelegt",
      removeGoal: "Leseziel für {{year}} entfernt",
      removeProgress: "Eintrag vom {{date}} entfernt: {{place}}",
      moveCopy: "Verschoben nach {{place}}",
      clearPlace: "Auf „Kein Ort“ gesetzt",
      wantPlace: "Auf der Liste „Will ich lesen“ verschoben",
    },
    reasons: {
      copy_lent: "Jemand anderes hat dieses Exemplar inzwischen verliehen.",
      due_before_start: "Das Rückgabedatum liegt vor dem Beginn der Ausleihe.",
      removeLent_one:
        "Ein Exemplar dieses Buchs ist verliehen. Sobald es zurück ist, lässt es sich entfernen.",
      removeLent_other:
        "Ein Exemplar eines dieser Bücher ist verliehen. Sobald es zurück ist, lassen sie sich entfernen.",
      demo_locked: "Demo-Konten können nicht geändert werden.",
      depends_on_refused:
        "Sie baute auf einer Änderung auf, die nicht gesendet wurde.",
      reading_changed:
        "Dein Lesestatus für dieses Buch hat sich inzwischen geändert, auf einem anderen Gerät oder durch eine Änderung, die nicht gesendet wurde.",
      notFound: {
        book: "Das Buch ist nicht mehr in der Bibliothek.",
        copy: "Dieses Exemplar ist nicht mehr in der Bibliothek.",
        loan: "Diese Ausleihe gibt es nicht mehr, oder sie hat den Server nie erreicht.",
      },
      conflict: "Sie passt nicht mehr zu dem, was der Server hat.",
      badRequest: {
        pages: "Das Buch hat inzwischen weniger Seiten.",
        pageCount: "Jemand hat eine Seite über dieser Seitenzahl eingetragen.",
        person: "Die Person wurde inzwischen gelöscht.",
        returnDate: "Die Ausleihe beginnt inzwischen nach diesem Datum.",
        place: "Der Ort wurde inzwischen gelöscht.",
        other: "Der Server hat die Angaben nicht angenommen.",
      },
      other: "Der Server hat sie nicht angenommen ({{code}}).",
    },
  },
  signOut: {
    title: "{{name}} abmelden?",
    message:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt. Beim nächsten Anmelden wird sie neu geladen.",
    messageUnsent_one:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt, zusammen mit {{count}} Änderung, die noch nicht gesendet wurde. Sie geht verloren.",
    messageUnsent_other:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt, zusammen mit {{count}} Änderungen, die noch nicht gesendet wurden. Sie gehen verloren.",
    messageToAdd_one:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt, zusammen mit {{count}} Buch auf der Liste „Hinzuzufügen“. Es geht verloren.",
    messageToAdd_other:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt, zusammen mit {{count}} Büchern auf der Liste „Hinzuzufügen“. Sie gehen verloren.",
    messageUnsentAndToAdd:
      "Dadurch werden die Bibliothek und die geladenen E-Books von diesem Gerät entfernt, zusammen mit Änderungen, die noch nicht gesendet wurden ({{changes}}), und Büchern auf der Liste „Hinzuzufügen“ ({{toAdd}}). Sie gehen verloren.",
    checks_one: "Die offene Prüfung wird ebenfalls gelöscht.",
    checks_other: "Die offenen Prüfungen werden ebenfalls gelöscht.",
  },
  expired: "Deine Sitzung ist abgelaufen.",
  waitingMark: "Wird noch gesendet",
  loading: "Deine Bibliothek wird geladen …",
  notLoaded:
    "Deine Bibliothek konnte nicht geladen werden. Hootshelf erreicht den Server unter {{address}} nicht.",
  tryAgain: "Erneut versuchen",
  needsServer: "Braucht eine Verbindung zum Server.",
} satisfies Translation<"sync">;
