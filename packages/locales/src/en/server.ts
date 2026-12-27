const server = {
  title: "Server",
  accountAndServer: "Account and server",
  intro:
    "Update the address if your server moved to a different host or port. To use a different server, sign out.",
  saved: "The server address was changed.",
  expired: "Your session has expired. Sign in again.",
  differentServer: "This address belongs to another server or account.",
  needsSetup:
    "This address does not belong to your current server, or your session has expired. Sign out to connect to a different server.",
  lastRefreshed: "Last refreshed",
  serverVersion: "Server version",
  appVersion: "App version",
};

export default server;

declare module "../types.ts" {
  interface Namespaces {
    server: typeof server;
  }
}
