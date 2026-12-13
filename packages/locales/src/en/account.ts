const account = {
  title: "Account",
  subtitle: "Your name and password",
  serverTitle: "Server",
  serverIntro:
    "Update the address if your server moved to a different host or port. To use a different server, sign out.",
  serverSaved: "The server address was changed.",
  differentServer:
    "This address does not belong to your current server, or your session has expired. Sign out to connect to a different server.",
  nameTitle: "Name",
  nameSaved: "Your name was changed.",
  passwordTitle: "Password",
  passwordIntro: "Changing your password signs you out on your other devices.",
  currentPassword: "Current password",
  newPassword: "New password",
  wrongPassword: "The current password is incorrect.",
  passwordSaved: "Your password was changed.",
};

export default account;

declare module "../types.ts" {
  interface Namespaces {
    account: typeof account;
  }
}
