const account = {
  title: "Account",
  subtitle: "Your name and password",
  serverTitle: "Server",
  serverIntro:
    "Update the address if your server moved to a different host or port. To use a different server, sign out.",
  serverSaved: "The server address was changed.",
  expired: "Your session has expired. Sign in again.",
  differentServer: "This address belongs to another server or account.",
  needsSetup:
    "This address does not belong to your current server, or your session has expired. Sign out to connect to a different server.",
  nameTitle: "Name",
  nameSaved: "Your name was changed.",
  passwordTitle: "Password",
  passwordIntro: "Changing your password signs you out on your other devices.",
  currentPassword: "Current password",
  newPassword: "New password",
  wrongPassword: "The current password is incorrect.",
  passwordSaved: "Your password was changed.",
  phoneTitle: "Phone app",
  phoneIntro:
    "The Hootshelf app for iPhone and Android scans barcodes, reads e-books and plays audiobooks, also offline.",
  phoneAddress: "In the app, enter this address:",
  phoneCopy: "Copy",
  phoneCopied: "Address copied",
  phoneCopyFailed:
    "The address could not be copied. It is selected, so copy it yourself.",
  phoneLocalOnly:
    "This address only works on this computer. On your phone, use the address other devices reach this server at, for example http://192.168.1.20:3000.",
  phoneSignIn: "…and sign in with {{email}} and your password.",
  phoneQr: "QR code to connect the phone app",
  phoneQrHint:
    "Or scan this code with the app's connect screen. It holds the address and your e-mail, not your password.",
  appStore: "App Store",
  playStore: "Google Play",
  dataTitle: "Import & export",
  readingImportTitle: "Import reading history",
  readingImportIntro:
    "Bring in books, dates, ratings and notes from a Goodreads or StoryGraph CSV export. Imports add reading entries for your account only.",
  readingImportAction: "Import reading history",
  opdsTitle: "E-readers (OPDS)",
  opdsIntro:
    "Browse and download e-books in apps such as KOReader, Thorium or Moon+ Reader. Create an app password instead of typing your real password into the reader.",
  opdsAddress: "OPDS catalogue address:",
  opdsCopied: "Catalogue address copied",
  appPasswordName: "Device or app name",
  appPasswordPlaceholder: "e.g. KOReader",
  appPasswordCreate: "Create app password",
  appPasswordCreatedTitle: "New app password",
  appPasswordCreatedHint:
    "Copy this password now. It will not be shown again. Sign in with {{email}} and this password.",
  appPasswordCopy: "Copy password",
  appPasswordCopied: "App password copied",
  appPasswordCopyFailed:
    "The password could not be copied. It is selected, so copy it yourself.",
  appPasswordEmpty: "No app passwords yet.",
  appPasswordCreatedAt: "Created {{date}}",
  appPasswordLastUsed: "Last used {{date}}",
  appPasswordNeverUsed: "Never used",
  appPasswordRevoke: "Revoke",
  appPasswordRevoked: "App password revoked",
};

export default account;

declare module "../types.ts" {
  interface Namespaces {
    account: typeof account;
  }
}
