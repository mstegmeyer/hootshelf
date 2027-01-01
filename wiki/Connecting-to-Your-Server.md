# Connecting to your server

You scan a code from the web app or enter your server's address, then sign in
with your email and password. Addresses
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

The app starts with the camera. Open Hootshelf in a web browser, go to
**Settings → Devices** and choose **A phone**: its second step shows the address
and a QR code. Tap "Open the camera" in the app and point it at the code. The
code holds the address and your e-mail, not your password, so only the password
is left to type. The page notices by itself when your phone has signed in. A
server older than the app may still show the code on its Account page.

"Type the address" opens the field for entering it by hand instead.
