import type { Translation } from "../types.ts";

export default {
  title: "Connexion à votre bibliothèque",
  intro: "Saisissez l’adresse du serveur qui héberge votre bibliothèque.",
  address: "Adresse du serveur",
  addressPlaceholder: "books.example.net",
  connect: "Se connecter au serveur",
  tryAgain: "Réessayer",
  found: "Serveur trouvé · version {{version}}",
  setupInBrowser:
    "Ce serveur n’a pas encore d’administrateur. Créez le compte administrateur dans un navigateur web, puis connectez-vous ici.",
  openInBrowser: "Ouvrir dans le navigateur",
  checkAgain: "Vérifier à nouveau",
  scanQr: "Scanner le QR code",
  scanQrPrompt:
    "Ouvrez Hootshelf dans un navigateur web et visez le QR code avec l’appareil photo. Il se trouve dans les paramètres, sous « Appareils » ou, sur un serveur plus ancien, sous « Applis et liseuses » ou « Compte ».",
  scanQrCancel: "Annuler",
  scanQrDenied:
    "L’accès à l’appareil photo est refusé. Autorisez-le dans Réglages ou saisissez l’adresse.",
  scanQrDeniedAndroid:
    "L’accès à l’appareil photo est refusé. Autorisez-le ou saisissez l’adresse.",
  scanQrAllow: "Autoriser l’accès",
  scanQrSettings: "Ouvrir les réglages",
  invalidLink:
    "Ce n’est pas un code de connexion Hootshelf. Utilisez le QR code des paramètres de l’application web, sous « Appareils » ou, sur un serveur plus ancien, sous « Applis et liseuses » ou « Compte ».",
  otherServer: {
    title: "Se connecter à un autre serveur ?",
    text: "Le lien ou le code mène à {{server}} au lieu de {{current}}. Ne continuez que si vous vous y attendiez.",
  },
  plainHttp:
    "Cette adresse n’est pas chiffrée (http://). Toute personne qui gère ou écoute un réseau Wi-Fi auquel votre téléphone se connecte peut accéder à votre compte. Une adresse en https:// l’empêche.",
  problems: {
    invalidAddress:
      "Saisissez l’adresse de votre serveur, par exemple books.example.net.",
    needsHTTPS:
      "Cette adresse est en dehors de votre réseau domestique : la connexion doit passer par HTTPS. Utilisez une adresse qui commence par https://.",
    unreachable:
      "Le serveur est injoignable. Vérifiez l’adresse et assurez-vous que le serveur est en marche.",
    noAnswer: "Aucune réponse au bout de {{seconds}} secondes.",
    notHootshelf: "Le serveur à cette adresse n’est pas un serveur Hootshelf.",
    updateServer:
      "Cette application nécessite un serveur plus récent. Mettez à jour Hootshelf sur votre serveur, puis réessayez.",
    updateApp:
      "Ce serveur nécessite une version plus récente de l’application. Mettez à jour l’application, puis réessayez.",
  },
} satisfies Translation<"connect">;
