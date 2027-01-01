const account = {
  youTitle: "Your account",
  youIntro: "You sign in with {{email}}.",
  nameHint: "The others at home see it.",
  nameEmpty: "Enter a name.",
  appearanceHint: "Only in this browser.",
  passwordChoose: "Choose a new password",
  passwordChange: "Change",
  title: "Account",
  nameTitle: "Name",
  nameSaved: "Your name was changed.",
  languageTitle: "Language",
  languageIntro:
    "It applies in every browser you sign in on. The phone app uses the phone's language.",
  languageDemo:
    "In the demo, it applies only in this browser until you sign out.",
  passwordTitle: "Password",
  passwordIntro: "Changing your password signs you out on your other devices.",
  revokeKeys: "Also revoke app passwords and API keys",
  revokeKeysHint:
    "Otherwise your e-readers, scripts and assistants keep access.",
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
  opdsTitle: "E-readers",
  ereadersIntro: "Use an app password on your e-reader, never your real one.",
  ereadersHelp: "Help",
  opdsAddress: "OPDS catalogue address",
  opdsCopied: "Catalogue address copied",
  addressLabel: "Address",
  syncAddress: "KOReader sync address",
  syncAddressCopied: "Sync address copied",
  syncMenuEntry: "Progress sync",
  syncStep1:
    "Open a book downloaded from Hootshelf, then <b>Progress sync</b> in the tools tab.",
  syncStep2: "<b>Custom sync server</b>: enter the sync address.",
  syncStep3:
    "<b>Register / Login</b>: {{email}}, app password, then <b>Login</b>, not Register.",
  syncStep4:
    "Turn on <b>Automatically keep documents in sync</b>, then <b>Push progress from this device now</b>.",
  syncDone:
    "The book then appears under Reading. Opening a book starts it, the last page finishes it.",
  appPasswordName: "Device or app name",
  appPasswordShownOnce: "Shown only once. Spaces are optional.",
  appPasswordCopy: "Copy password",
  appPasswordCopied: "App password copied",
  appPasswordCopyFailed:
    "The password could not be copied. It is selected, so copy it yourself.",
  appPasswordCreatedAt: "Created {{date}}",
  appPasswordLastUsed: "Last used {{date}}",
  appPasswordDownloadOnly: "Downloads only, cannot sync",
  appPasswordUnknownBook: "{{date}}: sent an unknown book",
  appPasswordRevoke: "Revoke",
  revokeTitle: "Revoke “{{name}}”?",
  revokeText: "It stops working at once.",
  appPasswordRevoked: "App password revoked",
  assistantsTitle: "Assistants and scripts",
  assistantsIntro:
    "Let an AI assistant or a script use your library. It acts as you.",
  apiKeyName: "Name",
  apiKeyAccess: "Access",
  apiKeyWrite: "Read and change",
  apiKeyRead: "Read only",
  apiKeyShownOnce: "Shown only once.",
  apiKeyCopy: "Copy key",
  apiKeyCopied: "API key copied",
  apiKeyCopyFailed: "Copying failed. The key is selected, copy it yourself.",
  apiKeyRevoked: "API key revoked",
  assistantsHelp: "Help",
  mcpAddress: "MCP address",
  mcpCopied: "MCP address copied",
  claudeCodeCommand: "Command for Claude Code",
  claudeCodeCopied: "Command copied",
  claudeCodeCopyFailed:
    "The command could not be copied. It is selected, so copy it yourself.",
  claudeCodeKey: "your key",
  mcpPublicHint:
    "Chat apps reach this address only if it is public and uses HTTPS.",
  mcpPrivacyHint: "What an assistant reads goes to the company that runs it.",
};

export default account;

declare module "../types.ts" {
  interface Namespaces {
    account: typeof account;
  }
}
