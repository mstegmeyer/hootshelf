import type { Translation } from "../types.ts";

export default {
  status: {
    offline: "Offline",
    refreshedToday: "Ultimo aggiornamento: oggi, {{time}}",
    refreshedOn: "Ultimo aggiornamento: {{date}}",
    tryAgain: "Riprova",
    trying: "Nuovo tentativo…",
    changeServer: "Modifica l’indirizzo del server",
    changeServerHint: "Se il tuo server ha un nuovo indirizzo",
    waiting_one: "{{count}} modifica in attesa di invio",
    waiting_other: "{{count}} modifiche in attesa di invio",
    notSent: "Modifiche non inviate",
    notSentCount_one: "{{count}} modifica rifiutata dal server",
    notSentCount_other: "{{count}} modifiche rifiutate dal server",
    stuck: "Invio bloccato",
    stuckCount_one: "Il server continua a dare errore su {{count}} modifica",
    stuckCount_other: "Il server continua a dare errore su {{count}} modifiche",
    updateApp: "Aggiorna l’app",
    updateAppHint: "Per sincronizzare, il server richiede un’app più recente.",
    updateServer: "Aggiorna il server",
    updateServerHint:
      "Per sincronizzare, questa app richiede un server più recente.",
  },
  notDeletedBoth:
    "{{first}} e {{second}}: eliminazione non riuscita. {{reason}}",
  notDeletedMany: "{{number}} eliminazioni non riuscite. {{reason}}",
  notSent: {
    title: "Modifiche non inviate",
    intro:
      "Il server ha rifiutato queste modifiche. Restano qui finché non le scarti.",
    empty: "Non resta nulla. Tutte le modifiche sono state inviate o scartate.",
    stuck: {
      title: "Invio bloccato",
      intro:
        "Il server ha dato errore più volte su queste modifiche. Quelle successive aspettano finché queste non vengono accettate o non le scarti.",
      reason: "Il server ha dato errore {{count}} volte di fila ({{code}}).",
    },
    refusedTitle: "Rifiutate",
    done: "Fine",
    discard: "Scarta",
    discardTitle: "Scartare questa modifica?",
    discardMessage:
      "{{change}}\n\nNon verrà inviata e non sarà possibile recuperarla.",
    tryAgain: "Riprova",
    madeToday: "Fatta oggi, {{time}}",
    madeOn: "Fatta: {{date}}",
    attempts: {
      want: "Segnato come “Da leggere”: {{date}}",
      reading: "Lettura iniziata: {{date}}",
      abandoned: "Abbandonato: {{date}}",
      progress: "Pagina {{page}} raggiunta: {{date}}",
      finish: "Finito: {{date}}",
      finishUndated: "Finito, data sconosciuta",
      reopen: "Non più segnato come letto",
      review: "Valutazione e nota",
      lend: "Prestato a {{name}}: {{date}}",
      return: "Segnato come restituito: {{date}} (prestito: {{name}})",
      editLoan: "Prestito modificato: {{name}}",
      pageCount: "Numero di pagine impostato: {{count}}",
      remove: "Rimosso dalla biblioteca",
      removeWith_one: "Rimosso dalla biblioteca con {{count}} altro libro",
      removeWith_other: "Rimosso dalla biblioteca con altri {{count}} libri",
      setGoal: "Obiettivo di lettura per il {{year}} impostato",
      removeGoal: "Obiettivo di lettura per il {{year}} rimosso",
      removeProgress: "Voce rimossa: {{place}}, {{date}}",
      moveCopy: "Spostato in {{place}}",
      clearPlace: "Impostato su “Nessun luogo”",
      wantPlace: "Spostato nella lista “Da leggere”",
    },
    reasons: {
      copy_lent: "Nel frattempo qualcun altro ha prestato questa copia.",
      due_before_start: "La scadenza precede l’inizio del prestito.",
      removeLent_one:
        "Una copia di questo libro è in prestito. Potrai rimuovere il libro dopo la restituzione.",
      removeLent_other:
        "Una copia di uno di questi libri è in prestito. Potrai rimuovere i libri dopo la restituzione.",
      demo_locked: "Gli account demo non si possono modificare.",
      depends_on_refused: "Dipendeva da una modifica che non è stata inviata.",
      reading_changed:
        "Nel frattempo il tuo stato di lettura di questo libro è cambiato, su un altro dispositivo o per una modifica che non è stata inviata.",
      notFound: {
        book: "Il libro non è più nella biblioteca.",
        copy: "Questa copia non è più nella biblioteca.",
        loan: "Questo prestito non esiste più, o non è mai arrivato al server.",
      },
      conflict: "Non corrisponde più ai dati del server.",
      badRequest: {
        pages: "Ora il libro ha meno pagine.",
        pageCount:
          "Qualcuno ha registrato una pagina oltre questo numero di pagine.",
        person: "Nel frattempo la persona è stata eliminata.",
        returnDate: "Ora il prestito inizia dopo questa data.",
        place: "Nel frattempo il luogo è stato eliminato.",
        other: "Il server non ha accettato i dati.",
      },
      other: "Il server non l’ha accettata ({{code}}).",
    },
  },
  signOut: {
    title: "Uscire dall’account di {{name}}?",
    message:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo. La biblioteca verrà scaricata di nuovo al prossimo accesso.",
    messageUnsent_one:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo, insieme a {{count}} modifica non ancora inviata, che andrà persa.",
    messageUnsent_other:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo, insieme a {{count}} modifiche non ancora inviate, che andranno perse.",
    messageToAdd_one:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo, insieme a {{count}} libro nella lista “Da aggiungere”, che andrà perso.",
    messageToAdd_other:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo, insieme a {{count}} libri nella lista “Da aggiungere”, che andranno persi.",
    messageUnsentAndToAdd:
      "La biblioteca e gli e-book scaricati verranno rimossi da questo dispositivo. Andranno perse anche le modifiche non ancora inviate ({{changes}}) e i libri nella lista “Da aggiungere” ({{toAdd}}).",
    checks_one: "Verrà eliminato anche il controllo aperto.",
    checks_other: "Verranno eliminati anche i controlli aperti.",
  },
  expired: "La sessione è scaduta.",
  waitingMark: "In attesa di invio",
  loading: "Caricamento della biblioteca…",
  notLoaded:
    "Impossibile caricare la biblioteca. Hootshelf non riesce a raggiungere il server all’indirizzo {{address}}.",
  tryAgain: "Riprova",
  needsServer: "Richiede una connessione al server.",
} satisfies Translation<"sync">;
