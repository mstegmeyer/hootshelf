import type { Translation } from "../types.ts";

export default {
  title: "Scanner des livres",
  close: "Fermer le scanner",
  torch: "Lampe torche",
  hint: "Cadrez le code-barres au dos du livre",
  notIsbn: "Ce code-barres n’est pas un ISBN.",
  prompt: "Scannez le code-barres d’un livre pour l’ajouter.",
  invalid: "Ce code-barres n’est pas un ISBN valide.",
  enterByHand: "Saisir à la main",
  foundOn: "trouvé dans : {{sources}}",
  addNext: "Ajouter et scanner le suivant",
  notThis: "Pas ce livre",
  withoutScanning: "Ajouter sans scanner",
  withoutScanningHint:
    "Chercher par titre, saisir à la main ou envoyer un e-book",
  added_one: "{{count}} livre ajouté pendant cette session",
  added_other: "{{count}} livres ajoutés pendant cette session",
  done: "OK",
  denied:
    "Hootshelf n’a pas accès à l’appareil photo. Pour scanner, autorisez cet accès pour Hootshelf dans l’application Réglages d’iOS.",
  deniedAndroid:
    "Hootshelf n’a pas accès à l’appareil photo. Pour scanner, autorisez cet accès pour Hootshelf.",
  allowCamera: "Autoriser l’accès",
  unavailable: "Aucun appareil photo n’est disponible pour scanner.",
  openSettings: "Ouvrir les réglages",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "Ce livre n’est pas connu sur cet appareil. Choisissez où il ira : il attend dans la liste « À ajouter » que le serveur soit de nouveau joignable.",
    keep: "Garder et scanner le suivant",
    kept: "L’ISBN {{isbn}} est dans la liste « À ajouter ».",
  },
  toAdd: {
    title: "À ajouter",
    count_one: "{{count}} livre scanné hors ligne",
    count_other: "{{count}} livres scannés hors ligne",
    waiting_one: "{{count}} livre scanné hors ligne attend d’être ajouté.",
    waiting_other:
      "{{count}} livres scannés hors ligne attendent d’être ajoutés.",
    show: "Afficher",
    intro:
      "Ces livres ont été scannés alors que le serveur était injoignable. Confirmez chacun d’eux d’après les informations des catalogues, ou supprimez-le de la liste.",
    empty: "La liste est vide. Tous les livres ont été ajoutés ou supprimés.",
    confirm: "Confirmer",
    discard: "Supprimer",
    scannedToday: "Scanné aujourd’hui à {{time}}",
    scannedOn: "Scanné le {{date}}",
    borrowedFrom: "Emprunté à {{name}} le {{date}}",
  },
} satisfies Translation<"scan">;
