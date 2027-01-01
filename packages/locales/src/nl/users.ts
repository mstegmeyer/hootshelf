import type { Translation } from "../types.ts";

export default {
  title: "Gebruikers",
  add: "Gebruiker toevoegen",
  addTitle: "Gebruiker toevoegen",
  addSubmit: "Toevoegen",
  emailTaken: "Er is al een gebruiker met dit e-mailadres.",
  roles: {
    admin: "Beheerder",
    member: "Lid",
  },
  added: "Sinds {{date}}",
  resetPassword: "Nieuw wachtwoord",
  resetTitle: "Nieuw wachtwoord voor {{name}}",
  resetDone: "Het wachtwoord van {{name}} is gewijzigd.",
  newPassword: "Nieuw wachtwoord",
  showPassword: "Wachtwoord tonen",
  generate: "Genereren",
  copyPassword: "Wachtwoord kopiëren",
  passwordCopied: "Wachtwoord gekopieerd",
  passwordCopyFailed:
    "Het wachtwoord kon niet worden gekopieerd. Het staat in het veld, dus je kunt het zelf kopiëren.",
  detailsTitle: "Inloggegevens voor {{name}}",
  detailsIntro:
    "Geef deze gegevens door. Het wachtwoord wordt alleen nu getoond en nergens bewaard.",
  detailsAddress: "Adres",
  detailsEmail: "E-mail",
  detailsPassword: "Wachtwoord",
  detailsCopied: "Inloggegevens gekopieerd",
  detailsCopyFailed:
    "De inloggegevens konden niet worden gekopieerd. De tekst is geselecteerd, dus je kunt die zelf kopiëren.",
  detailsMessageLabel: "Tekst om te versturen",
  detailsMessage:
    "Je Hootshelf-account: {{address}} · {{email}} · wachtwoord {{password}}. Je kunt het wachtwoord wijzigen in de instellingen.",
  revokeKeys: "Ook app-wachtwoorden en API-sleutels intrekken",
  revokeKeysHint:
    "Anders houden de e-readers, scripts en assistenten van deze persoon toegang.",
  resetSignsOut: "{{name}} wordt op alle apparaten uitgelogd.",
  makeAdmin: "Beheerder maken",
  makeAdminTitle: "{{name}} beheerder maken?",
  makeAdminText:
    "{{name}} kan dan gebruikers beheren: ze toevoegen, hun wachtwoord opnieuw instellen, hun rol wijzigen en ze verwijderen.",
  removeAdmin: "Beheerdersrol intrekken",
  removeAdminTitle: "Beheerdersrol van {{name}} intrekken?",
  removeAdminText: "{{name}} blijft lid en kan geen gebruikers meer beheren.",
  lastAdmin: "De laatste beheerder moet beheerder blijven.",
  remove: "Verwijderen",
  removeTitle: "{{name}} verwijderen?",
  removeText:
    "{{name}} kan dan niet meer inloggen en de bijbehorende leesgeschiedenis wordt verwijderd. Toegevoegde boeken en exemplaren blijven in de bibliotheek. Dit kan niet ongedaan worden gemaakt.",
  removeSubmit: "Gebruiker verwijderen",
  signIn: {
    title: "Wie zich kan aanmelden",
    intro:
      "Vrienden aan wie je alleen uitleent, hebben geen account nodig. Ze staan onder “Personen”.",
  },
  addSomeone: "Iemand toevoegen",
  everyone: "Voor iedereen thuis",
  wishlistLinks: {
    title: "Links naar verlanglijsten",
    hint: "Mensen zonder account kunnen een verlanglijst openen die je ze stuurt, als je server van buiten jullie huis bereikbaar is. Eerder verstuurde links werken alleen zolang dit aanstaat.",
    demo: "In de demo kun je de instellingen voor delen niet wijzigen.",
  },
  defaultLanguage: {
    title: "Taal voor nieuwe mensen",
    intro: "Ze kunnen die later wijzigen.",
    demo: "Dit kun je in de demo niet wijzigen.",
  },
  signsInNow: "{{name}} kan nu inloggen. Stuur dit naar {{name}}:",
  shownOnce: "Dit wordt maar één keer getoond.",
  sent: "Ik heb het verstuurd",
  choosePassword: "Zelf het wachtwoord kiezen",
  addNamed: "{{name}} toevoegen",
  emailInUse: "Dit e-mailadres is al in gebruik.",
  removeAccount:
    "Het account van {{name}} wordt verwijderd, met leesgeschiedenis, sterren, notities, bladwijzers en verlanglijst.",
  removeStays: "De boeken in de bibliotheek, plaatsen en uitleningen blijven.",
  removeKeep: "{{name}} houden",
  copyAll: "Alles kopiëren",
  loadMore: "Meer laden",
  menu: "Meer voor {{name}}",
  done: "Klaar",
} satisfies Translation<"users">;
