import type { Translation } from "../types.ts";

export default {
  share: "Partager la liste d’envies",
  heading: "Liste d’envies de {{name}}",
  dialog: {
    lead: "Toute personne qui a le lien voit votre liste d’envies sans se connecter : couvertures, titres, auteurs, votre nom et un lien pour acheter chaque livre.",
    leadNoBuy:
      "Toute personne qui a le lien voit votre liste d’envies sans se connecter : couvertures, titres, auteurs et votre nom.",
    surprise:
      "Les personnes qui ont le lien peuvent y réserver un livre, pour que personne ne l’achète en double. Vous ne saurez pas lequel. N’ouvrez donc pas le lien vous-même : votre navigateur pourrait montrer ce qui est déjà réservé.",
    reachCopy:
      "En dehors de chez vous, le lien ne s’ouvre que si votre Hootshelf est accessible depuis Internet. Sinon, copiez la liste sous forme de texte.",
    reachSend:
      "En dehors de chez vous, le lien ne s’ouvre que si votre Hootshelf est accessible depuis Internet. Sinon, envoyez la liste sous forme de texte.",
    homeOnly:
      "Cette adresse semble ne fonctionner que chez vous. Elle ne s’ouvre pas en dehors de votre réseau.",
    linkLabel: "Lien vers votre liste d’envies",
    create: "Créer un lien",
    createFailed: "Le lien n’a pas pu être créé. Réessayez.",
    copyLink: "Copier le lien",
    copyText: "Copier en texte",
    sendLink: "Envoyer le lien",
    sendText: "Envoyer en texte",
    message: "Ma liste d’envies : {{url}}",
    linkCopied: "Lien copié",
    textCopied: "Liste d’envies copiée",
    linkNotCopied:
      "Le lien n’a pas pu être copié. Il est sélectionné : copiez-le vous-même.",
    textNotCopied:
      "La liste n’a pas pu être copiée. Elle est sélectionnée : copiez-la vous-même.",
    notLoaded: "Le lien n’a pas pu être chargé.",
    offline:
      "Vous êtes hors ligne. Connectez-vous au serveur pour voir ou modifier le lien.",
    switchedOff: "Lien désactivé",
    linksOff:
      "Les liens vers les listes d’envies sont désactivés ici. Vous pouvez toujours envoyer votre liste sous forme de texte, et votre foyer la voit sur la page « Foyer ».",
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
