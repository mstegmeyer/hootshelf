# Phone apps

Hootshelf has a native app for iPhone, iPad and Android phones and tablets.
What it does, with screenshots, is in the [tour](features.md); what works
without a connection is under
[Offline in the phone apps](features.md#offline-in-the-phone-apps).

## Getting the app

> **TODO link** the App Store page once the iPhone app is released.

> **TODO link** the Google Play page once the Android app is released.

On Android you can also download the APK from the latest
[release](https://github.com/mstegmeyer/hootshelf/releases) on the phone and
open it. Android asks once whether the browser may install apps. A later
release installs over the one you have and keeps its data.

## Connecting to your server

You enter your server's address first, then your email and password. Addresses
inside your home network may use plain HTTP: private IP addresses (such as
`http://192.168.1.20:3000`), names without a dot, and names ending in `.local`,
`.home.arpa`, `.fritz.box`, `.lan`, `.internal` or `.home` (such as
`http://nas.fritz.box:3000`). Anything else needs HTTPS. Without a scheme the
app assumes `https://`.

If the app and the server share no sync format, the app stays readable and
says which of the two to update.
