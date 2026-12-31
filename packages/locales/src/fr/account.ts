import type { Translation } from "../types.ts";

export default {
  title: "Compte",
  nameTitle: "Nom",
  nameSaved: "Votre nom a été modifié.",
  languageTitle: "Langue",
  languageIntro:
    "Elle s’applique dans tous les navigateurs où vous vous connectez. L’application mobile utilise la langue du téléphone.",
  languageDemo:
    "Dans la démo, elle ne s’applique que dans ce navigateur, jusqu’à votre déconnexion.",
  passwordTitle: "Mot de passe",
  passwordIntro:
    "Si vous changez de mot de passe, vos autres appareils seront déconnectés.",
  revokeKeys: "Révoquer aussi les mots de passe d’application et les clés API",
  revokeKeysHint:
    "Sinon, vos liseuses, scripts et assistants gardent leur accès.",
  currentPassword: "Mot de passe actuel",
  newPassword: "Nouveau mot de passe",
  wrongPassword: "Le mot de passe actuel est incorrect.",
  passwordSaved: "Votre mot de passe a été modifié.",
  phoneTitle: "Application mobile",
  phoneIntro:
    "L’application Hootshelf pour iPhone et Android scanne les codes-barres, ouvre les e-books et lit les livres audio, même hors ligne.",
  phoneAddress: "Dans l’application, saisissez cette adresse :",
  phoneCopy: "Copier",
  phoneCopied: "Adresse copiée",
  phoneCopyFailed:
    "L’adresse n’a pas pu être copiée. Elle est sélectionnée : copiez-la vous-même.",
  phoneLocalOnly:
    "Cette adresse ne fonctionne que sur cet ordinateur. Sur votre téléphone, utilisez l’adresse à laquelle les autres appareils joignent ce serveur, par exemple http://192.168.1.20:3000.",
  phoneSignIn: "…et connectez-vous avec {{email}} et votre mot de passe.",
  phoneQr: "QR code pour connecter l’application mobile",
  phoneQrHint:
    "Ou scannez ce code depuis l’écran de connexion de l’application. Il contient l’adresse et votre e-mail, mais pas votre mot de passe.",
  appStore: "App Store",
  playStore: "Google Play",
  readingImportTitle: "Importer l’historique de lecture",
  readingImportIntro:
    "Récupérez les livres, dates, notes et commentaires d’un export CSV Goodreads ou StoryGraph. L’import n’ajoute des entrées de lecture qu’à votre compte.",
  readingImportAction: "Importer l’historique de lecture",
  opdsTitle: "Liseuses",
  ereadersIntro:
    "Sur votre liseuse, utilisez un mot de passe d’application, jamais votre vrai mot de passe.",
  ereadersHelp: "Aide",
  appPasswordsHeading: "Mots de passe d’application",
  opdsHeading: "Télécharger des livres (OPDS)",
  opdsAddress: "Adresse du catalogue OPDS",
  opdsCopied: "Adresse du catalogue copiée",
  syncHeading: "Synchroniser avec KOReader",
  syncIntro:
    "Reprenez votre lecture là où vous l’avez laissée, dans KOReader comme dans Hootshelf.",
  addressLabel: "Adresse",
  syncAddress: "Adresse de synchronisation KOReader",
  syncAddressCopied: "Adresse copiée",
  syncSetup: "Configurer KOReader",
  syncNeedsFirst: "Créez d’abord un mot de passe d’application.",
  syncNeedsNew:
    "Créez d’abord un nouveau mot de passe d’application. Les anciens ne permettent pas la synchronisation.",
  syncMenuEntry: "Synchronisation de la progr…",
  syncStep1:
    "Ouvrez un livre téléchargé depuis Hootshelf, puis « <b>Synchronisation de la progression</b> » dans l’onglet des outils.",
  syncStep2:
    "« <b>Serveur de synchronisation personnalisé</b> » : saisissez l’adresse de synchronisation.",
  syncStep3:
    "« <b>S’inscrire / S’identifier</b> » : {{email}}, mot de passe d’application, puis « <b>S’identifier</b> », et non « S’inscrire ».",
  syncStep4:
    "Activez « <b>Maintenir automatiquement la synchronisation des documents</b> », puis « <b>Transmettre la progression depuis cet appareil maintenant</b> ».",
  syncDone:
    "Le livre apparaît ensuite sous « Lecture ». Il est marqué comme commencé dès que vous l’ouvrez, et comme terminé à la dernière page.",
  appPasswordName: "Appareil ou application",
  appPasswordPlaceholder: "p. ex. KOReader",
  appPasswordCreate: "Créer",
  appPasswordCreatedTitle: "Nouveau mot de passe d’application",
  appPasswordShownOnce:
    "Affiché une seule fois. À saisir avec ou sans espaces.",
  appPasswordCopy: "Copier le mot de passe",
  appPasswordCopied: "Mot de passe copié",
  appPasswordCopyFailed:
    "Le mot de passe n’a pas pu être copié. Il est sélectionné : copiez-le vous-même.",
  appPasswordEmpty: "Aucun mot de passe d’application pour l’instant.",
  appPasswordCreatedAt: "Création : {{date}}",
  appPasswordLastUsed: "Dernière utilisation le {{date}}",
  appPasswordNeverUsed: "Aucune utilisation",
  appPasswordDownloadOnly: "Téléchargement seul, sans synchronisation",
  appPasswordUnknownBook: "{{date}} : livre inconnu reçu",
  appPasswordRevoke: "Révoquer",
  revokeTitle: "Révoquer « {{name}} » ?",
  revokeText: "L’accès prend fin immédiatement.",
  appPasswordRevoked: "Mot de passe d’application révoqué",
  assistantsTitle: "Assistants et scripts",
  assistantsIntro:
    "Laissez un assistant IA ou un script utiliser votre bibliothèque. Il agit en votre nom.",
  apiKeysHeading: "Clés API",
  apiKeyName: "Nom",
  apiKeyPlaceholder: "p. ex. Claude",
  apiKeyAccess: "Accès",
  apiKeyWrite: "Lecture et écriture",
  apiKeyRead: "Lecture seule",
  apiKeyCreatedTitle: "Nouvelle clé API : {{name}}",
  apiKeyShownOnce: "Affichée une seule fois.",
  apiKeyCopy: "Copier la clé",
  apiKeyCopied: "Clé API copiée",
  apiKeyCopyFailed:
    "La copie a échoué. La clé est sélectionnée : copiez-la vous-même.",
  apiKeyEmpty: "Aucune clé API pour l’instant.",
  apiKeyRevoked: "Clé API révoquée",
  assistantsHelp: "Aide",
  connectHeading: "Connecter un assistant",
  mcpAddress: "Adresse MCP",
  mcpCopied: "Adresse MCP copiée",
  claudeCodeCommand: "Commande pour Claude Code",
  claudeCodeCopied: "Commande copiée",
  claudeCodeCopyFailed:
    "La commande n’a pas pu être copiée. Elle est sélectionnée : copiez-la vous-même.",
  claudeCodeKey: "votre clé",
  mcpPublicHint:
    "Les applications de discussion n’accèdent à cette adresse que si elle est publique et utilise HTTPS.",
  mcpPrivacyHint:
    "Ce qu’un assistant lit est transmis à l’entreprise qui le fait fonctionner.",
} satisfies Translation<"account">;
