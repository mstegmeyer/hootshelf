# Connecting to your server

You enter your server's address first, then your email and password. Addresses
inside your home network may use plain HTTP: private IP addresses (such as
`http://192.168.1.20:3000`), names without a dot, and names ending in `.local`,
`.home.arpa`, `.fritz.box`, `.lan`, `.internal` or `.home` (such as
`http://nas.fritz.box:3000`). Anything else needs HTTPS. Without a scheme the
app assumes `https://`.

Plain HTTP is not encrypted, and the app cannot tell whether your server or
something else answers at such an address. Whoever runs a Wi-Fi network that
your phone joins, at home or away, can answer in its place and get into your
account, and whoever listens in can read your password when you sign in. An
address with `https://` prevents both: see [Reverse proxy](Reverse-Proxy.md).

If the app and the server share no sync format, the app stays readable and
says which of the two to update.

If your server moves to another address, the app says "Offline". Tap your picture on **Today**, then
**About → Change the address** and enter the new address; you stay signed in and keep what is on the
phone.

## With a QR code

Instead of typing, open Hootshelf in a web browser and go to **Settings →
Devices** and choose **A phone**: its second step shows the address to enter
and a QR code. Tap "Scan QR code" on the app's connect screen and point the
camera at it. The code holds the address and your e-mail, not your password.
The page notices by itself when your phone has signed in. A server older than the app may
still show it on its Account page.
