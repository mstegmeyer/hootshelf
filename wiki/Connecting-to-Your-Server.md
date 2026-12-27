# Connecting to your server

You enter your server's address first, then your email and password. Addresses
inside your home network may use plain HTTP: private IP addresses (such as
`http://192.168.1.20:3000`), names without a dot, and names ending in `.local`,
`.home.arpa`, `.fritz.box`, `.lan`, `.internal` or `.home` (such as
`http://nas.fritz.box:3000`). Anything else needs HTTPS. Without a scheme the
app assumes `https://`.

If the app and the server share no sync format, the app stays readable and
says which of the two to update.

If your server moves to another address, the app says "Offline". Open **More →
Server** and enter the new address; you stay signed in and keep what is on the
phone.

## With a QR code

Instead of typing, open Hootshelf in a web browser and go to **Settings → Apps
& e-readers**: it shows the address to enter and a QR code. Tap "Scan QR code"
on the app's connect screen and point the camera at it. The code holds the
address and your e-mail, not your password. A server older than the app may
still show it on its Account page.
