const connect = {
  title: "Connect to your library",
  intro: "Enter the address of the server that hosts your library.",
  address: "Server address",
  addressPlaceholder: "books.example.net",
  connect: "Connect",
  tryAgain: "Try again",
  found: "Server found · version {{version}}",
  setupInBrowser:
    "This server has no administrator yet. Create the administrator account in a web browser, then sign in here.",
  openInBrowser: "Open in browser",
  checkAgain: "Check again",
  scanQr: "Scan QR code",
  scanQrPrompt:
    "Open Hootshelf in a web browser and point the camera at the QR code. It is in the settings, under Devices. An older server has it under Apps & e-readers or Account.",
  scanQrCancel: "Cancel",
  scanQrDenied:
    "The camera is not allowed. Allow it in Settings, or type the address.",
  scanQrDeniedAndroid:
    "The camera is not allowed. Allow it, or type the address.",
  scanQrAllow: "Allow camera",
  scanQrSettings: "Open Settings",
  invalidLink:
    "This is not a Hootshelf connect code. Use the QR code in the web app’s settings, under Devices. An older server has it under Apps & e-readers or Account.",
  otherServer: {
    title: "Connect to another server?",
    text: "The link or code leads to {{server}} instead of {{current}}. Continue only if you expected this.",
  },
  plainHttp:
    "This address is not encrypted (http://). Whoever runs or listens in on a Wi-Fi network that your phone joins can get into your account. An address with https:// prevents that.",
  problems: {
    invalidAddress:
      "Enter the address of your server, for example books.example.net.",
    needsHTTPS:
      "This address is outside your home network, so the connection needs HTTPS. Use an address that starts with https://.",
    unreachable:
      "The server cannot be reached. Check the address and that the server is running.",
    noAnswer: "No answer within {{seconds}} seconds.",
    notHootshelf: "The server at this address is not a Hootshelf server.",
    updateServer:
      "This app needs a newer server. Update Hootshelf on your server, then try again.",
    updateApp:
      "This server needs a newer version of the app. Update the app, then try again.",
  },
};

export default connect;

declare module "../types.ts" {
  interface Namespaces {
    connect: typeof connect;
  }
}
