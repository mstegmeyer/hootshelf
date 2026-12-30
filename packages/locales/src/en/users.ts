const users = {
  title: "Users",
  add: "Add user",
  addTitle: "Add a user",
  addSubmit: "Add user",
  emailTaken: "A user with this email already exists.",
  roles: { admin: "Admin", member: "Member" },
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
  detailsCopy: "Copy",
  detailsShare: "Share",
  detailsCopied: "Sign-in details copied",
  detailsCopyFailed:
    "The sign-in details could not be copied. The text is selected, so copy it yourself.",
  detailsMessageLabel: "Text to send",
  detailsMessage:
    "Your Hootshelf account: {{address}} · {{email}} · password {{password}}. You can change the password under Account.",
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
  wishlistLinks: {
    title: "Wishlist links",
    label: "Let people without an account open wishlists",
    hint: "Needs a server that can be reached from outside your home.",
    demo: "Sharing settings cannot be changed in the demo.",
    offTitle: "Switch off wishlist links?",
    offText:
      "Links already sent stop working until this is on again. Meanwhile, “Share wishlist” offers the list as text.",
    offAction: "Switch off",
  },
  defaultLanguage: {
    title: "Language for new users",
    intro:
      "People you add start in it and can change it under Settings, Account. Existing users keep theirs.",
    demo: "This cannot be changed in the demo.",
  },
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
