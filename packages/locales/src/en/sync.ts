const sync = {
  status: {
    offline: "Offline",
    refreshedToday: "Last refreshed today at {{time}}",
    refreshedOn: "Last refreshed {{date}}",
    tryAgain: "Try again",
    trying: "Trying…",
    changeServer: "Change server address",
    changeServerHint: "If your server has a new address",
    waiting_one: "{{count}} change waiting to be sent",
    waiting_other: "{{count}} changes waiting to be sent",
    notSent: "Not sent",
    notSentCount_one: "{{count}} change the server refused",
    notSentCount_other: "{{count}} changes the server refused",
    stuck: "Not getting through",
    stuckCount_one: "The server keeps failing on {{count}} change",
    stuckCount_other: "The server keeps failing on {{count}} changes",
    updateApp: "Update the app",
    updateAppHint: "The server needs a newer app to sync.",
    updateServer: "Update the server",
    updateServerHint: "This app needs a newer server to sync.",
  },
  notDeletedBoth: "{{first}} and {{second}} could not be deleted. {{reason}}",
  notDeletedMany: "{{number}} deletions failed. {{reason}}",
  notSent: {
    title: "Not sent",
    intro:
      "The server refused these changes. They stay here until you discard them.",
    empty: "Nothing left. Every change was sent or discarded.",
    stuck: {
      title: "Not getting through",
      intro:
        "The server failed on these changes several times. The changes made after them wait until they get through or you discard them.",
      reason: "The server failed {{count}} times in a row ({{code}}).",
    },
    refusedTitle: "Refused",
    done: "Done",
    discard: "Discard",
    discardTitle: "Discard this change?",
    discardMessage:
      "{{change}}\n\nIt will not be sent and cannot be brought back.",
    tryAgain: "Try again",
    madeToday: "Made today at {{time}}",
    madeOn: "Made {{date}}",
    attempts: {
      want: "Marked “Want to read” on {{date}}",
      reading: "Started reading on {{date}}",
      abandoned: "Abandoned on {{date}}",
      progress: "Reached page {{page}} on {{date}}",
      finish: "Finished on {{date}}",
      finishUndated: "Finished, date not known",
      reopen: "Undid marking it as read",
      review: "Rating and note",
      lend: "Lent to {{name}} on {{date}}",
      return: "Marked returned on {{date}}, loan with {{name}}",
      editLoan: "Edited the loan with {{name}}",
      pageCount: "Set the page count to {{count}}",
      remove: "Removed from the library",
      removeWith_one: "Removed from the library with {{count}} other book",
      removeWith_other: "Removed from the library with {{count}} other books",
      setGoal: "Set the {{year}} reading goal",
      removeGoal: "Removed the {{year}} reading goal",
      removeProgress: "Removed the entry of {{date}}: {{place}}",
      moveCopy: "Moved to {{place}}",
      clearPlace: "Set to “No location”",
      wantPlace: "Moved on the “Want to read” list",
    },
    reasons: {
      copy_lent: "Someone else lent this copy out in the meantime.",
      due_before_start: "The due date lies before the start of the loan.",
      removeLent_one:
        "A copy of this book is lent out. It can be removed once it is back.",
      removeLent_other:
        "A copy of one of these books is lent out. They can be removed once it is back.",
      demo_locked: "Demo accounts cannot be changed.",
      depends_on_refused: "It built on a change that was not sent.",
      reading_changed:
        "Your reading status of this book changed in the meantime, on another device or through a change that was not sent.",
      notFound: {
        book: "The book is no longer in the library.",
        copy: "This copy is no longer in the library.",
        loan: "This loan no longer exists, or it never reached the server.",
      },
      conflict: "It no longer fits what the server has.",
      badRequest: {
        pages: "The book has fewer pages now.",
        pageCount: "Someone logged a page beyond this page count.",
        person: "The person was deleted in the meantime.",
        returnDate: "The loan now starts after this date.",
        place: "The place was deleted in the meantime.",
        other: "The server did not accept the details.",
      },
      other: "The server did not accept it ({{code}}).",
    },
  },
  signOut: {
    title: "Sign out {{name}}?",
    message:
      "This removes the library and downloaded e-books from this device. It is downloaded again when you sign in.",
    messageUnsent_one:
      "This removes the library and downloaded e-books from this device, together with {{count}} change that has not been sent. It will be lost.",
    messageUnsent_other:
      "This removes the library and downloaded e-books from this device, together with {{count}} changes that have not been sent. They will be lost.",
    messageToAdd_one:
      "This removes the library and downloaded e-books from this device, together with {{count}} book on the To add list. It will be lost.",
    messageToAdd_other:
      "This removes the library and downloaded e-books from this device, together with {{count}} books on the To add list. They will be lost.",
    messageUnsentAndToAdd:
      "This removes the library and downloaded e-books from this device, together with changes that have not been sent ({{changes}}) and books on the To add list ({{toAdd}}). They will be lost.",
    checks_one: "The open check will be deleted too.",
    checks_other: "The open checks will be deleted too.",
  },
  expired: "Your session has expired.",
  waitingMark: "Waiting to send",
  loading: "Loading your library…",
  notLoaded:
    "Your library could not be loaded. Hootshelf cannot reach the server at {{address}}.",
  tryAgain: "Try again",
  needsServer: "Needs a connection to the server.",
};

export default sync;

declare module "../types.ts" {
  interface Namespaces {
    sync: typeof sync;
  }
}
