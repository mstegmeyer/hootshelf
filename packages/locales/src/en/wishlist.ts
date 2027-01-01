const wishlist = {
  share: "Share wishlist",
  heading: "{{name}}’s wishlist",
  dialog: {
    lead: "Anyone with the link sees your wishlist without signing in.",
    surprise:
      "Others can mark what they buy. You are not shown which, so do not open the link yourself.",
    homeOnly:
      "This address looks like it only works at home. People outside your network cannot open it.",
    linkLabel: "Link to your wishlist",
    create: "Create link",
    createFailed: "The link could not be created. Try again.",
    copyText: "Copy as text",
    sendText: "Send as text",
    message: "My wishlist: {{url}}",
    linkNotCopied:
      "The link could not be copied. It is selected, so copy it yourself.",
    textNotCopied:
      "The list could not be copied. It is selected, so copy it yourself.",
    notLoaded: "The link could not be loaded.",
    switchedOff: "Link switched off",
    offline:
      "You are offline. Connect to the server to see or change the link.",
    goingOff: "Your link will be switched off",
    notSwitchedOff:
      "The link to your wishlist could not be switched off. {{reason}}",
    linksOff:
      "Links to wishlists are turned off here. You can still send your list as text, and your household sees it in Hootshelf.",
  },
  newLink: {
    title: "Make a new link?",
    text: "The old link stops working for everyone you sent it to. Books marked as taken stay marked.",
    action: "Make a new link",
  },
  switchOff: {
    title: "Switch off the link?",
    text: "Nobody can open your wishlist with it any more. Books marked as taken stay marked for your household.",
    action: "Switch off link",
  },
  preview: {
    open: "Open to anyone with the link",
    openHint: "They need no account.",
    surprise:
      "You are not shown what others have marked. Better not open the link yourself.",
    between: "Which ones are taken stays between the others.",
    closed: "Nobody can open it now.",
    find: "Find a book to wish for",
    menu: "More for the wishlist",
    share: "Share the list",
    copy: "Copy",
    copied: "Copied",
    send: "Send",
    made: "New link",
    loading: "Loading…",
    newAddress: "Switched on again, it gets a new address.",
    isNew: "This is the new link.",
  },
  mark: {
    take: "I’ll get this one",
    taken: "Taken",
    mine: "You’re getting this one",
    free: "Make available again",
    undo: "Undo",
    takeNamed: "I’ll get this one: {{title}}",
    freeNamed: "Make available again: {{title}}",
    undoNamed: "Undo: {{title}}",
    buyNamed: "Buy this book: {{title}}",
    marked: "Marked. Others now see this book as taken.",
    raced: "Somebody else marked this book a moment ago.",
    notSaved: "Not saved. Check your connection and try again.",
  },
  freeConfirm: {
    title: "Make this book available again?",
    text: "Somebody may have bought “{{title}}” already. Make it available only if you know that nobody has.",
    keep: "Keep as taken",
  },
  page: {
    previewTitle: "A wishlist",
    short: "Books {{name}} would like to have.",
    intro:
      "Books {{name}} would like to have. Would you like to give one? First choose “I’ll get this one”, so that nobody else buys it too. Then buy it wherever you like. {{name}} does not see which books you pick.",
    buyNote:
      "“Buy this book” opens a web page with links to several bookshops. The developer earns a commission on purchases through some of them.",
    own: "This is your own wishlist, as others see it. What is taken stays hidden from you.",
    empty: "There is nothing on the list at the moment.",
    goneTitle: "This link no longer works",
    goneText: "Ask the person who sent it to you for a new one.",
    failedTitle: "The wishlist could not be loaded",
    failedText: "Check your connection and try again.",
    tooMany: "Too many tries. Wait a minute and try again.",
  },
  household: {
    switchLabel: "Household view",
    activity: "Activity",
    wishlists: "Wishlists",
    hint: "Mark a book you are going to give, so that nobody buys it twice. Nobody sees the marks on their own list.",
    count_one: "{{count}} book",
    count_other: "{{count}} books",
    empty: "Nobody else in the household has a book on their wishlist.",
    notLoaded: "The wishlists could not be loaded.",
    offline:
      "You are offline. Connect to the server to see what is taken and to mark a book.",
  },
};

export default wishlist;

declare module "../types.ts" {
  interface Namespaces {
    wishlist: typeof wishlist;
  }
}
