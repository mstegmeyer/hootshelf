# Connecting to your server

You enter your server's address first, then your email and password. Addresses
inside your home network may use plain HTTP: private IP addresses (such as
`http://192.168.1.20:3000`), names without a dot, and names ending in `.local`,
`.home.arpa`, `.fritz.box`, `.lan`, `.internal` or `.home` (such as
`http://nas.fritz.box:3000`). Anything else needs HTTPS. Without a scheme the
app assumes `https://`.

If the app and the server share no sync format, the app stays readable and
says which of the two to update.

## With a QR code

Instead of typing, open your Account page in a web browser: it shows the
address to enter and a QR code. Tap "Scan QR code" on the app's connect screen
and point the camera at it. The code holds the address and your e-mail, not
your password.
