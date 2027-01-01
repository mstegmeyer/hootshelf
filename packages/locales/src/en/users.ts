const users = {
  title: "Users",
  add: "Add user",
  addTitle: "Add a user",
  addSubmit: "Add user",
  emailTaken: "A user with this email already exists.",
  roles: {
    admin: "Admin",
    member: "Member",
  },
  added: "Added {{date}}",
  resetPassword: "Reset password",
  resetTitle: "New password for {{name}}",
  resetDone: "The password for {{name}} was changed.",
  newPassword: "New password",
  showPassword: "Show password",
  generate: "Generate",
  copyPassword: "Copy password",
  passwordCopied: "Password copied",
  passwordCopyFailed:
    "The password could not be copied. It is in the field, so copy it yourself.",
  detailsTitle: "Sign-in details for {{name}}",
  detailsIntro:
    "Send these to them. The password is shown only now and is not kept anywhere.",
  detailsAddress: "Address",
  detailsEmail: "Email",
  detailsPassword: "Password",
  detailsCopied: "Sign-in details copied",
  detailsCopyFailed:
    "The sign-in details could not be copied. The text is selected, so copy it yourself.",
  detailsMessageLabel: "Text to send",
  detailsMessage:
    "Your Hootshelf account: {{address}} · {{email}} · password {{password}}. You can change the password in the settings.",
  revokeKeys: "Also revoke app passwords and API keys",
  revokeKeysHint:
    "Otherwise their e-readers, scripts and assistants keep access.",
  resetSignsOut: "{{name}} will be signed out on all devices.",
  makeAdmin: "Make admin",
  makeAdminTitle: "Make {{name}} an admin?",
  makeAdminText:
    "{{name}} will be able to manage users: add them, reset their passwords, change their roles and remove them.",
  removeAdmin: "Remove admin role",
  removeAdminTitle: "Remove the admin role from {{name}}?",
  removeAdminText:
    "{{name}} will stay a member and can no longer manage users.",
  lastAdmin: "The last admin must stay an admin.",
  remove: "Remove",
  removeTitle: "Remove {{name}}?",
  removeText:
    "{{name}} will no longer be able to sign in, and their reading history will be deleted. The books and copies they added stay in the library. This cannot be undone.",
  removeSubmit: "Remove user",
  signIn: {
    title: "Who can sign in",
    intro: "Friends you only lend to need no account. They are under People.",
  },
  addSomeone: "Add someone",
  everyone: "For everyone at home",
  wishlistLinks: {
    title: "Wishlist links",
    hint: "People without an account can open a wishlist you send them, if your server can be reached from outside your home. Links already sent work only while this is on.",
    demo: "Sharing settings cannot be changed in the demo.",
  },
  defaultLanguage: {
    title: "Language for new people",
    intro: "They can change it later.",
    demo: "This cannot be changed in the demo.",
  },
  signsInNow: "{{name}} can sign in now. Send this to {{name}}:",
  shownOnce: "It is shown only once.",
  sent: "I have sent it",
  choosePassword: "Choose the password yourself",
  addNamed: "Add {{name}}",
  emailInUse: "Somebody has this email already.",
  removeAccount:
    "The account of {{name}}, with reading history, stars, notes, bookmarks and wishlist, is deleted.",
  removeStays: "The books in the library, places and loans stay.",
  removeKeep: "Keep {{name}}",
  copyAll: "Copy all",
  loadMore: "Load more",
  menu: "More for {{name}}",
  done: "Done",
};

export default users;

declare module "../types.ts" {
  interface Namespaces {
    users: typeof users;
  }
}
