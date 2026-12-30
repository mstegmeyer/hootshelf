import type { Translation } from "../types.ts";

export default {
  add: "Transcript toevoegen",
  manage: "Transcript beheren",
  title: "Transcript",
  intro:
    "Met een transcript kun je in dit luisterboek een zin zoeken, vanaf daar luisteren en meelezen tijdens het luisteren.",
  format:
    "Upload een WebVTT-bestand (.vtt), zoals whisper.cpp en de meeste programma’s het maken: één voor het hele luisterboek, of één voor elk bestand ervan.",
  upload: "Transcript uploaden",
  uploadAnother: "Een ander uploaden",
  added_one: "Toegevoegd op {{date}} · {{formatted}} regel",
  added_other: "Toegevoegd op {{date}} · {{formatted}} regels",
  noCopy:
    "Het staat alleen in de database van Hootshelf: naast de audio heeft een ander bestand al de naam die het nodig heeft, of er kan niet in de map worden geschreven.",
  download: "Downloaden (VTT)",
  remove: "Verwijderen",
  removeTitle: "Het transcript verwijderen?",
  removeText:
    "Niemand kan dan nog een zin in dit luisterboek zoeken of meelezen. Het luisterboek blijft.",
  chosen: "Klopt dit?",
  wholeBook: "Hele luisterboek",
  lines_one: "{{formatted}} regel",
  lines_other: "{{formatted}} regels",
  noLines: "geen regels",
  replaces: "Dit vervangt het huidige transcript.",
  save: "Transcript opslaan",
  chooseOthers: "Andere bestanden kiezen",
  saved: "Transcript opgeslagen",
  done: "Klaar",
  refused: {
    unknownLength:
      "Hootshelf kon niet lezen hoe lang “{{track}}” duurt, dus de tijden daarna zouden niet kloppen. Dit luisterboek kan geen transcript krijgen.",
    wrongNumber_one:
      "Dit luisterboek heeft één bestand en je hebt er {{files}} gekozen. Kies één transcript.",
    wrongNumber_other:
      "Dit luisterboek heeft {{formatted}} bestanden en je hebt er {{files}} gekozen. Kies één transcript voor alles, of één per bestand.",
    notWebVtt: "“{{file}}” is geen WebVTT-bestand.",
    noLines: "“{{file}}” heeft geen regels.",
    afterEnd:
      "“{{file}}” heeft een regel op {{start}}, maar de audio eindigt op {{end}}. Hoort het bij een ander luisterboek?",
    replaced:
      "Dit luisterboek is intussen vervangen. Sluit dit venster en probeer het opnieuw.",
    tooLarge: "Deze bestanden zijn te groot.",
  },
  replaceAudiobook:
    "Als er een transcript is, wordt dat ook verwijderd, tenzij de nieuwe bestanden er een meebrengen.",
  search: "In luisterboek zoeken",
  searchField: "Een zin die je nog weet",
  searchAll: "In luisterboeken zoeken",
  inAudiobooks: "In luisterboeken",
  showAll: "Alles tonen",
  nothing: "Geen zin gevonden.",
  typeMore: "Typ minstens drie letters.",
  tooMany:
    "Dit zijn de eerste {{formatted}}. Voeg een woord toe om er minder te zien.",
  playFrom: "Afspelen vanaf {{time}}",
  outdatedTitle: "Dit luisterboek is vervangen",
  outdatedText:
    "Op dit apparaat staat het oude nog. Het nieuwe wordt vanzelf via wifi gedownload zodra de speler gesloten is. Daarna kun je deze zin afspelen.",
  readAlong: {
    action: "Transcript",
    close: "Transcript sluiten",
    back: "Terug naar de huidige regel",
    end: "Tot hier getranscribeerd",
  },
  transcribe: {
    action: "In deze browser transcriberen",
    continue: "Doorgaan ({{done}} van {{total}} klaar)",
    language: "Gesproken taal",
    chooseLanguage: "Kies een taal",
    model: {
      label: "Spraakmodel",
      best: {
        title: "Beste kwaliteit",
        text: "Maakt de minste fouten, maar duurt langer en heeft meer geheugen nodig.",
      },
      small: {
        title: "Klein",
        text: "Sneller en met minder geheugen, maar verstaat meer woorden verkeerd.",
      },
      maker: "Gemaakt door {{name}}",
      converter: "Browserversie door {{name}}",
    },
    energy:
      "Dit kost veel energie en het apparaat kan heet worden. Laat het aan de stroom.",
    firstTime:
      "De eerste keer wordt {{size}} van Hugging Face geladen en blijft het model in deze browser bewaard. De audio blijft binnen je huishouden.",
    mobileData: "Liever niet via mobiele data.",
    loadingModel: "Spraakmodel laden: {{loaded}} van {{total}}",
    running: "Bezig met transcriberen",
    progress: "{{done}} van {{total}}",
    left: "nog ongeveer {{time}}",
    keepOpen:
      "Houd dit tabblad open en de computer wakker. Je kunt Hootshelf gewoon blijven gebruiken.",
    keepVisible:
      "Houd dit tabblad zichtbaar en de computer wakker: Safari pauzeert kort nadat het tabblad verborgen of bedekt is. Je kunt Hootshelf gewoon blijven gebruiken.",
    keepInFront:
      "Houd deze pagina open en op de voorgrond, met het scherm aan.",
    stop: "Stoppen",
    waiting: "Dit luisterboek is als volgende aan de beurt, na “{{title}}”.",
    leaveLine: "Uit de wachtrij halen",
    offline:
      "Geen verbinding met de server. De regels worden bewaard en later verstuurd.",
    shell: "“{{title}}” wordt getranscribeerd",
    shellMore_one: "Nog {{formatted}} in de wachtrij",
    shellMore_other: "Nog {{formatted}} in de wachtrij",
    done: "“{{title}}” is getranscribeerd",
    failed: "Het transcriberen van “{{title}}” is afgebroken",
    upTo: "Getranscribeerd tot {{time}}. In dit deel kun je al zoeken.",
    made_one:
      "In de browser gemaakt op {{date}} met {{model}} · {{formatted}} regel",
    made_other:
      "In de browser gemaakt op {{date}} met {{model}} · {{formatted}} regels",
    again: "Opnieuw transcriberen",
    startOver: "Opnieuw beginnen",
    otherDevice:
      "Dit transcript is begonnen met {{model}}, dat hier niet werkt. Ga ermee verder op een computer of begin hier opnieuw. Dat vervangt wat al klaar is.",
    modelGone:
      "Dit transcript is begonnen met {{model}}, dat Hootshelf niet meer aanbiedt. Je kunt alleen opnieuw beginnen. Dat vervangt wat al klaar is.",
    cannot: {
      noHttps: "Transcriberen heeft een HTTPS-verbinding nodig.",
      howHttps: "Zo stel je dat in",
      noGraphics:
        "Deze browser of de grafische chip van dit apparaat kan het spraakmodel niet uitvoeren. Probeer het met een actuele versie van Chrome, Safari of Firefox.",
      language:
        "Het spraakmodel kent de taal van dit luisterboek niet ({{language}}).",
    },
    ended: {
      movedOn:
        "Dit transcript is ergens anders gewijzigd, daarom is het transcriberen hier gestopt.",
      noModel:
        "Het spraakmodel kon niet worden geladen. Controleer de internetverbinding en probeer het opnieuw.",
      unreadable:
        "Deze browser kan de bestanden van dit luisterboek niet lezen.",
      broken:
        "Het transcriberen is door een fout gestopt. Wat klaar was, is opgeslagen.",
    },
  },
} satisfies Translation<"transcripts">;
