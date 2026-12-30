import type { Translation } from "../types.ts";

export default {
  add: "Aggiungi una trascrizione",
  manage: "Gestisci la trascrizione",
  title: "Trascrizione",
  intro:
    "Con una trascrizione puoi cercare una frase in questo audiolibro, ascoltare da lì e seguire il testo mentre ascolti.",
  format:
    "Carica un file WebVTT (.vtt), come quelli creati da whisper.cpp e dalla maggior parte degli strumenti: uno per tutto l’audiolibro, o uno per ciascuno dei suoi file.",
  upload: "Carica una trascrizione",
  uploadAnother: "Carica un’altra",
  added_one: "Aggiunta il {{date}} · {{formatted}} riga",
  added_other: "Aggiunta il {{date}} · {{formatted}} righe",
  noCopy:
    "Si trova solo nel database di Hootshelf: accanto all’audio un altro file ha già il nome che le serve, oppure non è possibile scrivere nella cartella.",
  download: "Scarica (VTT)",
  remove: "Rimuovi",
  removeTitle: "Rimuovere la trascrizione?",
  removeText:
    "Nessuno potrà più cercare una frase in questo audiolibro né seguirne il testo. L’audiolibro resta.",
  chosen: "È tutto giusto?",
  wholeBook: "Audiolibro intero",
  lines_one: "{{formatted}} riga",
  lines_other: "{{formatted}} righe",
  noLines: "nessuna riga",
  replaces: "Sostituisce la trascrizione esistente.",
  save: "Salva trascrizione",
  chooseOthers: "Scegli altri file",
  saved: "Trascrizione salvata",
  done: "Fine",
  refused: {
    unknownLength:
      "Hootshelf non è riuscito a leggere quanto dura “{{track}}”, quindi i tempi successivi sarebbero sbagliati. Questo audiolibro non può avere una trascrizione.",
    wrongNumber_one:
      "Questo audiolibro ha un solo file. File scelti: {{files}}. Scegli una sola trascrizione.",
    wrongNumber_other:
      "Questo audiolibro ha {{formatted}} file. File scelti: {{files}}. Scegli una trascrizione per tutto, o una per ogni file.",
    notWebVtt: "“{{file}}” non è un file WebVTT.",
    noLines: "“{{file}}” non ha righe.",
    afterEnd:
      "“{{file}}” ha una riga a {{start}}, ma il suo audio finisce a {{end}}. È di un altro audiolibro?",
    replaced:
      "Nel frattempo questo audiolibro è stato sostituito. Chiudi questa finestra e riprova.",
    tooLarge: "Questi file sono troppo grandi.",
  },
  replaceAudiobook:
    "Se ha una trascrizione, verrà rimossa anche quella, a meno che i nuovi file non ne portino una.",
  search: "Cerca nell’audiolibro",
  searchField: "Una frase che ricordi",
  searchAll: "Cerca negli audiolibri",
  inAudiobooks: "Negli audiolibri",
  showAll: "Mostra tutto",
  nothing: "Nessuna frase trovata.",
  typeMore: "Digita almeno tre lettere.",
  tooMany:
    "Questi sono i primi {{formatted}}. Aggiungi una parola per vederne meno.",
  playFrom: "Riproduci da {{time}}",
  outdatedTitle: "Questo audiolibro è stato sostituito",
  outdatedText:
    "Questo dispositivo ha ancora quello vecchio. Quello nuovo si scarica da solo con il Wi‑Fi quando il player è chiuso. Poi potrai riprodurre questa frase.",
  readAlong: {
    action: "Trascrizione",
    close: "Chiudi la trascrizione",
    back: "Torna alla riga attuale",
    end: "Trascritto fin qui",
  },
  transcribe: {
    action: "Trascrivi in questo browser",
    continue: "Continua (fatto: {{done}} di {{total}})",
    language: "Lingua parlata",
    chooseLanguage: "Scegli una lingua",
    model: {
      label: "Modello vocale",
      best: {
        title: "Qualità migliore",
        text: "Fa meno errori, ma impiega più tempo e richiede più memoria.",
      },
      small: {
        title: "Piccolo",
        text: "Più veloce e con meno memoria, ma capisce male più parole.",
      },
      maker: "Creato da {{name}}",
      converter: "Versione per browser di {{name}}",
    },
    energy:
      "Consuma molta energia e il dispositivo può scaldarsi molto. Tienilo collegato alla corrente.",
    firstTime:
      "La prima volta vengono scaricati {{size}} da Hugging Face e il modello resta in questo browser. L’audio non esce da casa tua.",
    mobileData: "Meglio non con i dati mobili.",
    loadingModel: "Caricamento del modello vocale: {{loaded}} di {{total}}",
    running: "Trascrizione in corso",
    progress: "{{done}} di {{total}}",
    left: "ancora circa {{time}}",
    keepOpen:
      "Tieni aperta questa scheda e non lasciare che il computer vada in stop. Puoi continuare a usare Hootshelf.",
    keepVisible:
      "Tieni visibile questa scheda e non lasciare che il computer vada in stop: Safari va in pausa poco dopo che la scheda è nascosta o coperta. Puoi continuare a usare Hootshelf.",
    keepInFront:
      "Tieni questa pagina aperta e in primo piano, con lo schermo acceso.",
    stop: "Interrompi",
    waiting: "Questo audiolibro è il prossimo in coda, dopo “{{title}}”.",
    leaveLine: "Togli dalla coda",
    offline:
      "Nessuna connessione al server. Le righe vengono conservate e inviate più tardi.",
    shell: "Trascrizione di “{{title}}” in corso",
    shellMore_one: "{{formatted}} altro in coda",
    shellMore_other: "{{formatted}} altri in coda",
    done: "“{{title}}” è stato trascritto",
    failed: "La trascrizione di “{{title}}” si è interrotta",
    upTo: "Trascritto fino a {{time}}. Puoi già cercare in questa parte.",
    made_one:
      "Creata nel browser il {{date}} con {{model}} · {{formatted}} riga",
    made_other:
      "Creata nel browser il {{date}} con {{model}} · {{formatted}} righe",
    again: "Trascrivi di nuovo",
    startOver: "Ricomincia",
    otherDevice:
      "Questa trascrizione è stata iniziata con {{model}}, che qui non funziona. Continuala su un computer oppure ricomincia qui. Così sostituisci la parte già fatta.",
    modelGone:
      "Questa trascrizione è stata iniziata con {{model}}, che Hootshelf non offre più. Puoi solo ricominciare. Così sostituisci la parte già fatta.",
    cannot: {
      noHttps: "La trascrizione richiede una connessione HTTPS.",
      howHttps: "Come configurarla",
      noGraphics:
        "Questo browser o il chip grafico di questo dispositivo non riesce a eseguire il modello vocale. Prova con una versione recente di Chrome, Safari o Firefox.",
      language:
        "Il modello vocale non conosce la lingua di questo audiolibro ({{language}}).",
    },
    ended: {
      movedOn:
        "Questa trascrizione è stata modificata altrove, quindi qui si è interrotta.",
      noModel:
        "Impossibile caricare il modello vocale. Controlla la connessione a internet e riprova.",
      unreadable:
        "Questo browser non riesce a leggere i file di questo audiolibro.",
      broken:
        "La trascrizione si è interrotta per un errore. La parte già fatta è salvata.",
    },
  },
} satisfies Translation<"transcripts">;
