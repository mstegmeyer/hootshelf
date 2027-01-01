import type { Translation } from "../types.ts";

export default {
  status: {
    offline: "Hors ligne",
    refreshedToday: "Dernière actualisation aujourd’hui à {{time}}",
    refreshedOn: "Dernière actualisation le {{date}}",
    tryAgain: "Réessayer",
    trying: "Nouvel essai…",
    changeServer: "Modifier l’adresse du serveur",
    changeServerHint: "Si votre serveur a une nouvelle adresse",
    waiting_one: "{{count}} modification en attente d’envoi",
    waiting_other: "{{count}} modifications en attente d’envoi",
    notSent: "Non envoyées",
    notSentCount_one: "{{count}} modification refusée par le serveur",
    notSentCount_other: "{{count}} modifications refusées par le serveur",
    stuck: "Envoi bloqué",
    stuckCount_one: "Le serveur n’arrive pas à traiter {{count}} modification",
    stuckCount_other:
      "Le serveur n’arrive pas à traiter {{count}} modifications",
    updateApp: "Mettre à jour l’application",
    updateAppHint:
      "Le serveur nécessite une application plus récente pour synchroniser.",
    updateServer: "Mettre à jour le serveur",
    updateServerHint:
      "Cette application nécessite un serveur plus récent pour synchroniser.",
  },
  notDeletedBoth:
    "{{first}} et {{second}} : suppression impossible. {{reason}}",
  notDeletedMany: "{{number}} suppressions ont échoué. {{reason}}",
  notSent: {
    title: "Non envoyées",
    intro:
      "Le serveur a refusé ces modifications. Elles restent ici jusqu’à ce que vous les supprimiez.",
    empty:
      "La liste est vide. Toutes les modifications ont été envoyées ou supprimées.",
    stuck: {
      title: "Envoi bloqué",
      intro:
        "Le serveur n’a pas pu traiter ces modifications, malgré plusieurs essais. Les suivantes attendent que celles-ci passent ou soient supprimées.",
      reason: "Le serveur a échoué {{count}} fois de suite ({{code}}).",
    },
    refusedTitle: "Refusées",
    done: "OK",
    discard: "Supprimer",
    discardTitle: "Supprimer cette modification ?",
    discardMessage:
      "{{change}}\n\nElle ne sera pas envoyée et ne pourra pas être récupérée.",
    tryAgain: "Réessayer",
    madeToday: "Faite aujourd’hui à {{time}}",
    madeOn: "Faite le {{date}}",
    attempts: {
      want: "Marqué « À lire » le {{date}}",
      reading: "Lecture commencée le {{date}}",
      abandoned: "Abandonné le {{date}}",
      progress: "Page {{page}} atteinte le {{date}}",
      finish: "Terminé le {{date}}",
      finishUndated: "Terminé, date inconnue",
      reopen: "Marquage comme lu annulé",
      review: "Note et commentaire",
      lend: "Prêté à {{name}} le {{date}}",
      return: "Marqué comme rendu le {{date}} (prêt : {{name}})",
      editLoan: "Prêt modifié ({{name}})",
      pageCount: "Nombre de pages fixé à {{count}}",
      remove: "Retiré de la bibliothèque",
      removeWith_one: "Retiré de la bibliothèque avec {{count}} autre livre",
      removeWith_other:
        "Retiré de la bibliothèque avec {{count}} autres livres",
      setGoal: "Objectif de lecture {{year}} défini",
      removeGoal: "Objectif de lecture {{year}} supprimé",
      removeProgress: "Entrée du {{date}} supprimée : {{place}}",
      moveCopy: "Déplacé vers {{place}}",
      clearPlace: "Passé en « Sans emplacement »",
      wantPlace: "Déplacé dans la liste « À lire »",
    },
    reasons: {
      copy_lent: "Quelqu’un d’autre a prêté cet exemplaire entre-temps.",
      due_before_start:
        "La date de retour prévue est antérieure au début du prêt.",
      removeLent_one:
        "Un exemplaire de ce livre est prêté. Vous pourrez retirer le livre une fois l’exemplaire rendu.",
      removeLent_other:
        "Un exemplaire de l’un de ces livres est prêté. Vous pourrez retirer les livres une fois l’exemplaire rendu.",
      demo_locked: "Les comptes de démo ne peuvent pas être modifiés.",
      depends_on_refused:
        "Elle dépendait d’une modification qui n’a pas été envoyée.",
      reading_changed:
        "Votre statut de lecture pour ce livre a changé entre-temps, sur un autre appareil ou à cause d’une modification qui n’a pas été envoyée.",
      notFound: {
        book: "Le livre n’est plus dans la bibliothèque.",
        copy: "Cet exemplaire n’est plus dans la bibliothèque.",
        loan: "Ce prêt n’existe plus, ou il n’est jamais parvenu au serveur.",
      },
      conflict: "Elle ne correspond plus aux données du serveur.",
      badRequest: {
        pages: "Le livre a maintenant moins de pages.",
        pageCount:
          "Quelqu’un a enregistré une page au-delà de ce nombre de pages.",
        person: "La personne a été supprimée entre-temps.",
        returnDate: "Le prêt commence maintenant après cette date.",
        place: "L’emplacement a été supprimé entre-temps.",
        other: "Le serveur n’a pas accepté les informations.",
      },
      other: "Le serveur ne l’a pas acceptée ({{code}}).",
    },
  },
  signOut: {
    title: "Déconnecter {{name}} ?",
    message:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil. La bibliothèque sera de nouveau téléchargée à la prochaine connexion.",
    messageUnsent_one:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil, ainsi que {{count}} modification qui n’a pas été envoyée. Elle sera perdue.",
    messageUnsent_other:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil, ainsi que {{count}} modifications qui n’ont pas été envoyées. Elles seront perdues.",
    messageToAdd_one:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil, ainsi que {{count}} livre de la liste « À ajouter ». Il sera perdu.",
    messageToAdd_other:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil, ainsi que {{count}} livres de la liste « À ajouter ». Ils seront perdus.",
    messageUnsentAndToAdd:
      "La bibliothèque et les e-books téléchargés seront supprimés de cet appareil, ainsi que les modifications non envoyées ({{changes}}) et les livres de la liste « À ajouter » ({{toAdd}}). Ces modifications et ces livres seront perdus.",
    checks_one: "La vérification en cours sera aussi supprimée.",
    checks_other: "Les vérifications en cours seront aussi supprimées.",
  },
  expired: "Votre session a expiré.",
  waitingMark: "En attente d’envoi",
  loading: "Chargement de votre bibliothèque…",
  notLoaded:
    "Votre bibliothèque n’a pas pu être chargée. Hootshelf ne parvient pas à joindre le serveur à l’adresse {{address}}.",
  tryAgain: "Réessayer",
  needsServer: "Nécessite une connexion au serveur.",
} satisfies Translation<"sync">;
