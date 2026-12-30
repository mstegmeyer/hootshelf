import type { Translation } from "../types.ts";

export default {
  title: "Gebruikers",
  add: "Gebruiker toevoegen",
  addTitle: "Gebruiker toevoegen",
  addSubmit: "Toevoegen",
  emailTaken: "Er is al een gebruiker met dit e-mailadres.",
  roles: { admin: "Beheerder", member: "Lid" },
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
  detailsCopy: "Kopiëren",
  detailsShare: "Delen",
  detailsCopied: "Inloggegevens gekopieerd",
  detailsCopyFailed:
    "De inloggegevens konden niet worden gekopieerd. De tekst is geselecteerd, dus je kunt die zelf kopiëren.",
  detailsMessageLabel: "Tekst om te versturen",
  detailsMessage:
    "Je Hootshelf-account: {{address}} · {{email}} · wachtwoord {{password}}. Je kunt het wachtwoord wijzigen bij Account.",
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
  wishlistLinks: {
    title: "Links naar verlanglijsten",
    label: "Mensen zonder account mogen verlanglijsten openen",
    hint: "Daarvoor moet de server van buiten jullie huis bereikbaar zijn.",
    demo: "In de demo kun je de instellingen voor delen niet wijzigen.",
    offTitle: "Links naar verlanglijsten uitzetten?",
    offText:
      "Eerder verstuurde links werken niet totdat je dit weer aanzet. Tot die tijd biedt “Verlanglijst delen” de lijst als tekst aan.",
    offAction: "Uitzetten",
  },
  defaultLanguage: {
    title: "Taal voor nieuwe gebruikers",
    intro:
      "Wie je toevoegt, begint met deze taal en kan die wijzigen in “Instellingen” onder “Account”. Bestaande gebruikers houden hun eigen taal.",
    demo: "Dit kun je in de demo niet wijzigen.",
  },
  loadMore: "Meer laden",
  menu: "Meer voor {{name}}",
  done: "Klaar",
} satisfies Translation<"users">;
