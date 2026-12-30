import type { Translation } from "../types.ts";

export default {
  title: "Utilisateurs",
  add: "Ajouter un utilisateur",
  addTitle: "Ajouter un utilisateur",
  addSubmit: "Ajouter",
  emailTaken: "Un utilisateur avec cette adresse e-mail existe déjà.",
  roles: { admin: "Admin", member: "Membre" },
  added: "Depuis le {{date}}",
  resetPassword: "Mot de passe",
  resetTitle: "Nouveau mot de passe pour {{name}}",
  resetDone: "Mot de passe modifié pour {{name}}.",
  newPassword: "Nouveau mot de passe",
  showPassword: "Afficher le mot de passe",
  generate: "Générer",
  copyPassword: "Copier le mot de passe",
  passwordCopied: "Mot de passe copié",
  passwordCopyFailed:
    "Le mot de passe n’a pas pu être copié. Il est dans le champ : copiez-le vous-même.",
  detailsTitle: "Identifiants pour {{name}}",
  detailsIntro:
    "Transmettez-les à cette personne. Le mot de passe n’est affiché que maintenant et n’est conservé nulle part.",
  detailsAddress: "Adresse",
  detailsEmail: "E-mail",
  detailsPassword: "Mot de passe",
  detailsCopy: "Copier",
  detailsShare: "Partager",
  detailsCopied: "Identifiants copiés",
  detailsCopyFailed:
    "Les identifiants n’ont pas pu être copiés. Le texte est sélectionné : copiez-le vous-même.",
  detailsMessageLabel: "Texte à envoyer",
  detailsMessage:
    "Compte Hootshelf : {{address}} · {{email}} · mot de passe {{password}}. Le mot de passe peut être changé sous « Compte ».",
  revokeKeys: "Révoquer aussi les mots de passe d’application et les clés API",
  revokeKeysHint:
    "Sinon, ses liseuses, scripts et assistants gardent leur accès.",
  resetSignsOut: "{{name}} devra se reconnecter sur tous ses appareils.",
  makeAdmin: "Donner le rôle d’admin",
  makeAdminTitle: "Donner le rôle d’admin à {{name}} ?",
  makeAdminText:
    "{{name}} pourra gérer les utilisateurs : les ajouter, réinitialiser leurs mots de passe, changer leurs rôles et les supprimer.",
  removeAdmin: "Retirer le rôle d’admin",
  removeAdminTitle: "Retirer le rôle d’admin à {{name}} ?",
  removeAdminText:
    "{{name}} restera membre, mais ne pourra plus gérer les utilisateurs.",
  lastAdmin: "Il doit rester au moins un admin.",
  remove: "Supprimer",
  removeTitle: "Supprimer {{name}} ?",
  removeText:
    "{{name}} ne pourra plus se connecter et son historique de lecture sera supprimé. Les livres et exemplaires ajoutés par cette personne restent dans la bibliothèque. Cette action est irréversible.",
  removeSubmit: "Supprimer l’utilisateur",
  wishlistLinks: {
    title: "Liens vers les listes d’envies",
    label: "Autoriser les personnes sans compte à ouvrir les listes d’envies",
    hint: "Le serveur doit être accessible depuis l’extérieur de chez vous.",
    demo: "Dans la démo, les réglages de partage ne peuvent pas être modifiés.",
    offTitle: "Désactiver les liens vers les listes d’envies ?",
    offText:
      "Les liens déjà envoyés ne fonctionnent plus tant que l’option n’est pas réactivée. En attendant, « Partager la liste » propose la liste sous forme de texte.",
    offAction: "Désactiver",
  },
  defaultLanguage: {
    title: "Langue des nouveaux utilisateurs",
    intro:
      "Les personnes que vous ajoutez commencent avec cette langue et peuvent la changer sous « Paramètres » > « Compte ». Les utilisateurs existants gardent la leur.",
    demo: "Ce réglage ne peut pas être modifié dans la démo.",
  },
  loadMore: "Charger plus",
  menu: "Options pour {{name}}",
  done: "OK",
} satisfies Translation<"users">;
