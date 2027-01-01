import type { Translation } from "../types.ts";

export default {
  share: "Partager la liste",
  heading: "Liste d’envies : {{name}}",
  dialog: {
    lead: "Toute personne qui a le lien voit votre liste d’envies sans se connecter.",
    surprise:
      "D’autres peuvent réserver ce qu’ils achètent. Vous ne saurez pas quoi, donc n’ouvrez pas le lien vous-même.",
    homeOnly:
      "Cette adresse semble ne fonctionner que chez vous. Elle ne s’ouvre pas en dehors de votre réseau.",
    linkLabel: "Lien vers votre liste d’envies",
    create: "Créer un lien",
    createFailed: "Le lien n’a pas pu être créé. Réessayez.",
    copyText: "Copier la liste",
    sendText: "Envoyer la liste",
    message: "Ma liste d’envies : {{url}}",
    linkNotCopied:
      "Le lien n’a pas pu être copié. Il est sélectionné : copiez-le vous-même.",
    textNotCopied:
      "La liste n’a pas pu être copiée. Elle est sélectionnée : copiez-la vous-même.",
    notLoaded: "Le lien n’a pas pu être chargé.",
    switchedOff: "Lien désactivé",
    offline:
      "Vous êtes hors ligne. Connectez-vous au serveur pour voir ou modifier le lien.",
    goingOff: "Votre lien va bientôt être désactivé",
    notSwitchedOff:
      "Le lien vers votre liste d’envies n’a pas pu être désactivé. {{reason}}",
    linksOff:
      "Les liens vers les listes d’envies sont désactivés ici. Vous pouvez toujours envoyer votre liste sous forme de texte, et votre foyer la voit dans Hootshelf.",
  },
  newLink: {
    title: "Créer un nouveau lien ?",
    text: "L’ancien lien ne fonctionnera plus pour les personnes à qui vous l’avez envoyé. Les livres réservés le restent.",
    action: "Créer un nouveau lien",
  },
  switchOff: {
    title: "Désactiver le lien ?",
    text: "Plus personne ne pourra ouvrir votre liste d’envies avec ce lien. Les livres réservés le restent pour votre foyer.",
    action: "Désactiver le lien",
  },
  preview: {
    open: "Ouverte à toute personne avec le lien",
    openHint: "Aucun compte n’est nécessaire.",
    surprise:
      "Vous ne voyez pas ce que les autres ont réservé. Mieux vaut ne pas ouvrir le lien vous-même.",
    between: "Ce qui est pris reste entre les autres.",
    closed: "Personne ne peut l’ouvrir pour l’instant.",
    find: "Trouver un livre à souhaiter",
    menu: "Plus pour la liste d’envies",
    share: "Partager la liste",
    copy: "Copier",
    copied: "Copié",
    send: "Envoyer",
    made: "Nouveau lien",
    loading: "Chargement…",
    newAddress: "Réactivé, il aura une nouvelle adresse.",
    isNew: "Voici le nouveau lien.",
  },
  mark: {
    take: "Je l’offre",
    taken: "Déjà réservé",
    mine: "Vous l’offrez",
    free: "Rendre disponible",
    undo: "Annuler",
    takeNamed: "Je l’offre : {{title}}",
    freeNamed: "Rendre disponible : {{title}}",
    undoNamed: "Annuler : {{title}}",
    buyNamed: "Acheter ce livre : {{title}}",
    marked: "C’est noté. Pour les autres, ce livre est maintenant réservé.",
    raced: "Quelqu’un d’autre vient de réserver ce livre.",
    notSaved: "Non enregistré. Vérifiez votre connexion et réessayez.",
  },
  freeConfirm: {
    title: "Rendre ce livre disponible ?",
    text: "Quelqu’un a peut-être déjà acheté « {{title}} ». Ne le rendez disponible que si vous savez que ce n’est pas le cas.",
    keep: "Laisser réservé",
  },
  page: {
    previewTitle: "Une liste d’envies",
    short: "Des livres qui feraient plaisir à {{name}}.",
    intro:
      "Voici des livres qui feraient plaisir à {{name}}. Vous aimeriez en offrir un ? Choisissez d’abord « Je l’offre », pour que personne d’autre ne l’achète aussi. Achetez-le ensuite où vous voulez. {{name}} ne voit pas quels livres vous choisissez.",
    buyNote:
      "« Acheter ce livre » ouvre une page web avec des liens vers plusieurs librairies. Le développeur touche une commission sur les achats effectués auprès de certaines d’entre elles.",
    own: "Voici votre propre liste d’envies, telle que les autres la voient. Ce qui est réservé ne vous est pas montré.",
    empty: "Il n’y a rien sur la liste pour le moment.",
    goneTitle: "Ce lien ne fonctionne plus",
    goneText: "Demandez-en un nouveau à la personne qui vous l’a envoyé.",
    failedTitle: "La liste d’envies n’a pas pu être chargée",
    failedText: "Vérifiez votre connexion et réessayez.",
    tooMany: "Trop de tentatives. Attendez une minute et réessayez.",
  },
  household: {
    switchLabel: "Vue du foyer",
    activity: "Activité",
    wishlists: "Listes d’envies",
    hint: "Réservez un livre que vous allez offrir, pour que personne ne l’achète en double. Personne ne voit les réservations sur sa propre liste.",
    count_one: "{{count}} livre",
    count_other: "{{count}} livres",
    empty: "Personne d’autre dans le foyer n’a de livre sur sa liste d’envies.",
    notLoaded: "Les listes d’envies n’ont pas pu être chargées.",
    offline:
      "Vous êtes hors ligne. Connectez-vous au serveur pour voir ce qui est réservé et pour réserver un livre.",
  },
} satisfies Translation<"wishlist">;
