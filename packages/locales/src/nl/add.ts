import type { Translation } from "../types.ts";

const add = {
  back: "Terug naar de resultaten",
  another: "Nog een toevoegen",
  keep: {
    switch: "Blijven toevoegen",
    next: "De volgende: titel of ISBN",
    tray: "Zojuist toegevoegd",
    adding: "Toevoegen…",
  },
  where: {
    here: "Van jou, op {{place}}",
    noPlace: "Van jou, zonder plek",
    lent: "Van jou, {{person}} heeft het",
    ebook: "Van jou, als e-book",
    audiobook: "Van jou, als luisterboek",
    borrowed: "Geleend van {{person}}",
  },
  edition: {
    ask: "Welke heb je in je hand?",
    mine: "Deze heb je",
    other: "Het is een ander boek",
    choose: "Kies eerst de uitgave die je hebt.",
    pages_one: "{{count}} pagina",
    pages_other: "{{count}} pagina’s",
  },
  whose: {
    ours_one: "Is van ons",
    ours_other: "Van ons",
    more: "Nog een exemplaar",
    wishlist: "Verlanglijst",
    is_one: "Dit boek is",
    is_other: "Deze boeken zijn",
    where_one: "Waar komt het?",
    where_other: "Waar komen ze?",
    without: "Zonder plek",
    elsewhere: "Andere plek",
    who_one: "Van wie is het?",
    who_other: "Van wie zijn ze?",
    wishHint:
      "Het komt op je verlanglijst, die anderen zien als je haar deelt. Het telt niet als van jou.",
  },
  more: {
    title: "Meer",
    reading: "Ik lees het",
    series: "Reeks",
    position: "Nummer in de reeks",
  },
  byHand: {
    noTitle: "Geef het boek eerst een titel.",
  },
  file: {
    goesWithChosen: "{{name}} hoort bij het boek dat je kiest",
    leftOut_one:
      "Alleen e-books en audiobestanden kunnen worden toegevoegd. {{names}} is weggelaten.",
    leftOut_other:
      "Alleen e-books en audiobestanden kunnen worden toegevoegd. {{names}} zijn weggelaten.",
    next: "Volgende: {{name}}",
    nextMore_one: "Volgende: {{name}}, nog {{count}}",
    nextMore_other: "Volgende: {{name}}, nog {{count}}",
    folderHint: "Kijk voor een hele map bij Instellingen, Bestanden.",
    goesWith: "{{name}} hoort bij {{title}}",
    dropped: "{{name}} is niet toegevoegd",
  },
  button: {
    place: "Toevoegen aan {{place}}",
    library: "Toevoegen aan je bibliotheek",
    borrowed: "Toevoegen als geleend van {{person}}",
    borrowedNobody: "Toevoegen als geleend",
    wish: "Op mijn verlanglijst zetten",
  },
  done: {
    place: "Op {{place}}",
    library: "In je bibliotheek",
    borrowed: "Geleend",
    wish: "Op je verlanglijst",
    kept: "Bewaard voor later",
  },
  added: {
    place: "{{title}} staat op {{place}}",
    library: "{{title}} staat in je bibliotheek",
    borrowed: "{{title}} is geleend van {{person}}",
    wish: "{{title}} staat op je verlanglijst",
    noStatus: "{{message}}. Het is niet gemarkeerd als ‘bezig met lezen’.",
  },
} satisfies Translation<"add">;

export default add;
