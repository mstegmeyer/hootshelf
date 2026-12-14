# <img src="apps/web/public/favicon.svg" width="40" alt="" align="top"> Hootshelf

A self-hosted library for the books in your household. One instance holds one
library shared by everyone who lives with you: which books you own and where
they stand, who borrowed what, and what each of you is reading.

<p align="center">
  <img src="docs/screenshots/library.webp" width="100%" alt="The library as a grid of book covers, with filters for place, format, availability, reading status and genre">
</p>

- **Add a book by its ISBN.** Scan the barcode with the phone app or type the
  number. Title, authors, cover, genre and binding come from Open Library and
  the Deutsche Nationalbibliothek, and from Google Books if you set an API key.
- **Know where every copy is.** Places can be nested as deep as you like (room,
  shelf, box), and a book can have several copies.
- **Track reading per person.** Want to read, reading, read or abandoned, with
  progress by page or by listening time and statistics per year for each
  person and the whole household. Books you read but do not own count too.
- **Keep track of loans.** Who has which of your books and since when, and what
  you borrowed from whom.
- **Keep e-books in order.** Upload EPUB and PDF files; they are stored as
  `<author>/<title>` in a folder you can sync to an e-reader.
- **Listen to audiobooks.** M4B files with chapters and audiobooks of several
  MP3 or M4A files, uploaded in the browser or copied to a folder on the
  server. The player in the browser and in the phone apps keeps your place
  across devices and logs your progress as you listen; the phone apps download
  an audiobook and play it in the background.
- **English and German**, in the browser and in the phone apps.

<p align="center">
  <img src="docs/screenshots/book.webp" width="49%" alt="A book's page with its copies, the reader's progress and what the rest of the household read">
  <img src="docs/screenshots/statistics.webp" width="49%" alt="Statistics: books and pages per month, books per year and by genre">
</p>
<p align="center">
  <img src="docs/screenshots/reading.webp" width="49%" alt="The reading page with the current books, the reading list and the wishlist">
  <img src="docs/screenshots/loans.webp" width="49%" alt="Loans: books lent out, books borrowed and the people involved">
</p>
<p align="center">
  <img src="docs/screenshots/phone-library.webp" width="24%" alt="The library on a phone">
  <img src="docs/screenshots/phone-book.webp" width="24%" alt="A book's page on a phone">
  <img src="docs/screenshots/phone-add.webp" width="24%" alt="Adding a book by its ISBN on a phone, with genre and format filled in">
  <img src="docs/screenshots/phone-filter.webp" width="24%" alt="Sorting and filtering the library on a phone">
</p>

The screenshots show a made-up household; the book covers belong to their
publishers.

> **Young project.** It is usable, but expect breaking changes between
> versions.

## Quick start with Docker Compose

In an empty folder:

```sh
curl -O https://raw.githubusercontent.com/mstegmeyer/hootshelf/main/docker-compose.yml
docker compose up -d
```

The image `ghcr.io/mstegmeyer/hootshelf`, also on Docker Hub as
`mstegmeyer/hootshelf`, runs on x86 and 64-bit ARM. `latest`
is the newest release; to update only when you choose, put a version such as
`0.2` or `0.2.0` in place of `latest`. Run `docker compose pull` and
`docker compose up -d` to update. In a checkout of this repository,
`docker compose up -d --build` builds the image from the source instead.

Open <http://localhost:3000>. The first visitor creates the admin account;
after that there is no public sign-up, and the admin adds household members on
the Users page.

All data lives in the `/data` volume (`library.db` and the generated auth
secret). E-book files live in the `/ebook` volume, organised as
`<author>/<title>.epub` (or `.pdf`), with the author written surname first as
the book's "Sort as" value. Audiobook files live in the `/audiobook`
volume, as `<author>/<title>/` with the tracks inside. Copy an audiobook, a
folder or a single file, into `/audiobook/_import` to add it from the web app;
MP3, M4A and M4B are taken. `_import`, `_uploads` and temporary `.replaced-*`
and `.moving-*` folders belong to the server; a replacement or move that a stop
interrupted is undone at the next start. The server owns both folders: it
renames and moves files when a book's title or "Sort as" changes, and writes
title, authors and cover into EPUBs that are not copy-protected. The folders may be synced
elsewhere, for example to an e-reader, but nothing else should write into them.
If you sync `/audiobook` (`AUDIOBOOK_DIR`), exclude `_uploads`, `_import`,
`.replaced-*` and `.moving-*` from your sync tool — for example, in Syncthing's
`.stignore`:

```text
/_uploads
/_import
/.replaced-*
.moving-*
```

The e-book folder holds hidden `.*.tmp` files while a file is written or
replaced; exclude `.*.tmp` there if your sync tool would pick them up.

Back up all three volumes.

Updating from 0.3 or earlier: the e-book folder moved. Change the mount
`/library` to `/ebook` (and `LIBRARY_DIR` to `EBOOK_DIR`), and add a mount for
`/audiobook`. The container refuses to start while something is mounted at
`/library`.

### Configuration

| Variable          | Default                                | Purpose                                                                                                                                                                       |
| ----------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | `3000`                                 | HTTP port (`1`–`65535`)                                                                                                                                                       |
| `HOST`            | unset (all interfaces)                 | Interface address to bind, such as `127.0.0.1` behind a local reverse proxy                                                                                                   |
| `DATA_DIR`        | `./data` (`/data` in Docker)           | Where the database lives; keep it on a local disk                                                                                                                             |
| `EBOOK_DIR`       | `./ebook` (`/ebook` in Docker)         | Where the e-book files live; may be a synced or network folder                                                                                                                |
| `AUDIOBOOK_DIR`   | `./audiobook` (`/audiobook` in Docker) | Where the audiobook files live; may be a synced or network folder                                                                                                             |
| `AUTH_SECRET`     | generated into `DATA_DIR`              | Signs sessions (at least 32 characters when set)                                                                                                                              |
| `BASE_URL`        | unset                                  | Public `http://` or `https://` address, such as `https://books.example.net`. Set it behind an HTTPS reverse proxy; then only that address is accepted and cookies are secure. |
| `TRUSTED_ORIGINS` | unset                                  | Comma-separated extra `http://` or `https://` origins accepted alongside `BASE_URL`, e.g. for households reaching the server over both LAN and an external proxy              |
| `TRUST_PROXY`     | `off`                                  | Reverse-proxy hops to trust for `X-Forwarded-For`: `off`/`false`/`0` (ignore it), `on`/`true`/`1` (1 hop), or a positive integer `N` (`N` hops from the right)                |
| `BUY_LINK`        | `on`                                   | Whether wishlist books show a buy link (`on`/`true`/`1` or `off`/`false`/`0`)                                                                                                 |

Boolean settings (`BUY_LINK`, `DEMO`) accept `on`/`true`/`1` and `off`/`false`/`0` (case-insensitive) and refuse other values on startup.

Sign-in and the other account requests are rate limited per client address.
With `TRUST_PROXY=off` (the default), that is the address of the connection and
`X-Forwarded-For` is ignored even when `BASE_URL` is set. Set `TRUST_PROXY=1`
(or `on`) behind a reverse proxy so the server takes the client address from the
last entry of `X-Forwarded-For`, or `TRUST_PROXY=2` behind two proxies (such as
a CDN in front of a reverse proxy). Each proxy must set or append that header
(nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`; Caddy
and Traefik do it by default). Do not expose the server directly when
`TRUST_PROXY` is enabled, or clients could choose their own address.

Book metadata is looked up in Open Library and the catalogue of the Deutsche
Nationalbibliothek. Google Books needs an API key and is only asked when one is
set. The base URLs exist so tests can point the server at a local stub.

The cover comes from the first source that has one, in the order the sources
are asked: the DNB first for ISBNs starting with 978-3, Open Library first for
all others. When no source has a cover for the edition, the cover of another
edition of the same work on Open Library is taken. A book without a cover
offers "Look for a cover" on its page, which runs the same lookup for its
ISBNs.

The DNB has covers for most German books, but the server does not ask for them
unless you set `DNB_COVERS_URL` to `https://portal.dnb.de/opac/mvb/cover`.
The DNB [shows these covers](https://www.dnb.de/EN/catalogueimage) in its own
catalogue through the cover service of the VLB, under an agreement for
libraries, and refers anyone who wants to re-use them to the VLB. Whether your
use is covered is for you to decide. When it is set, a lookup shows no preview
of such a cover, because the service does not answer browsers; the cover
appears once the book is added.

| Variable                  | Default                           | Purpose                      |
| ------------------------- | --------------------------------- | ---------------------------- |
| `GOOGLE_BOOKS_API_KEY`    | unset                             | Enables Google Books lookups |
| `OPEN_LIBRARY_URL`        | `https://openlibrary.org`         | Open Library base URL        |
| `OPEN_LIBRARY_COVERS_URL` | `https://covers.openlibrary.org`  | Open Library cover images    |
| `GOOGLE_BOOKS_URL`        | `https://www.googleapis.com`      | Google Books base URL        |
| `DNB_SRU_URL`             | `https://services.dnb.de/sru/dnb` | DNB SRU catalogue endpoint   |
| `DNB_COVERS_URL`          | unset                             | Enables DNB cover images     |

With Docker Compose, put your own settings in a `docker-compose.override.yml`
next to the example. Compose merges it in, and git ignores it:

```yaml
services:
  hootshelf:
    environment:
      GOOGLE_BOOKS_API_KEY: your-key
```

The server runs as the owner of `/data`, so a host folder such as a NAS share
works without changing its permissions; `/ebook` and `/audiobook` must be
writable by the same user. A named volume, or a folder Docker creates, belongs
to the unprivileged `node` user (uid 1000). The server never runs as root.

To run a public demo that resets itself, see [docs/demo.md](docs/demo.md).

## Development

You need [pnpm](https://pnpm.io) 12.18.0 and nothing else: pnpm downloads the
Node.js version pinned in `package.json` (`devEngines.runtime`, currently
26.15.0) during `pnpm install` and runs every script with it. CI and the Docker
image use the same version. Run tools through pnpm (`pnpm exec node …`), not a
globally installed Node.

```sh
pnpm install
pnpm dev          # API on :3000, web app on :5173 with hot reload
```

| Command            | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `pnpm dev`         | Server and web app in watch mode; Vite proxies `/api` to the server |
| `pnpm build`       | Production build of the server bundle and the web app               |
| `pnpm lint`        | Biome lint and format check (`pnpm format` fixes)                   |
| `pnpm typecheck`   | TypeScript in every package                                         |
| `pnpm test`        | Vitest unit and integration tests                                   |
| `pnpm e2e`         | Builds, then runs Playwright against the production server          |
| `pnpm screenshots` | Builds, then retakes the screenshots at the top of this page        |
| `pnpm db:generate` | Generates a migration after changing `apps/server/src/db/schema.ts` |

Before the first `pnpm e2e`, install the browsers:
`pnpm --filter @hootshelf/e2e exec playwright install chromium webkit`.

`pnpm screenshots` fills a fresh server with the made-up household from
`apps/server/src/features/demo/household.ts` and writes the pictures to
`docs/screenshots`. It takes the covers from Open Library, so it needs the
network.

The API is described by OpenAPI at `/api/v1/openapi.json`.

## Phone apps

`apps/mobile` is a native app for iPhone and Android, built with React Native on Expo. On
an iPad, an Android tablet or an unfolded foldable it shows the chosen book
beside the list. It keeps a copy of the whole library on the phone, so you can read and search it
without a connection. Reading status, progress, finishing a book, lending and
returning work offline too: they wait on the phone and are sent once the
server can be reached again. Everything else needs the server. The camera
scans barcodes; an unknown ISBN scanned offline waits on a "To add" list.

<p align="center">
  <img src="docs/screenshots/app-ios-library.webp" width="24%" alt="The library in the iPhone app">
  <img src="docs/screenshots/app-ios-book.webp" width="24%" alt="A book's page in the iPhone app">
  <img src="docs/screenshots/app-ios-reading.webp" width="24%" alt="The reading page in the iPhone app">
  <img src="docs/screenshots/app-ios-statistics.webp" width="24%" alt="Statistics in the iPhone app">
</p>

<p align="center">
  <img src="docs/screenshots/app-android-library.webp" width="24%" alt="The library in the Android app">
  <img src="docs/screenshots/app-android-book.webp" width="24%" alt="A book's page in the Android app">
  <img src="docs/screenshots/app-android-progress.webp" width="24%" alt="Logging reading progress in the Android app">
  <img src="docs/screenshots/app-android-loans.webp" width="24%" alt="Loans in the Android app">
</p>

You enter your server's address first, then your email and password. Addresses
inside your home network may use plain HTTP: private IP addresses (such as
`http://192.168.1.20:3000`), names without a dot, and names ending in `.local`,
`.home.arpa`, `.fritz.box`, `.lan`, `.internal` or `.home` (such as
`http://nas.fritz.box:3000`). Anything else needs HTTPS. Without a scheme the
app assumes `https://`. If the app and the server share no sync format, the
app stays readable and says which of the two to update.

### iPhone

You need Xcode 26 or later and CocoaPods. The `ios` folder is generated from
`apps/mobile/app.config.ts` and not committed. To build the app and start it
in the simulator:

```sh
LANG=en_US.UTF-8 pnpm --filter @hootshelf/mobile ios
```

In the simulator, `http://localhost:3000` reaches a server started on the same
Mac with `pnpm build` and `NODE_ENV=production pnpm --filter @hootshelf/server start`.
The simulator has no camera, so scanning only works on a device.

To put the app on your iPhone, the build has to be signed with your own Apple
developer team (a free Apple account works for personal use). Create
`apps/mobile/.env.local`, which git ignores, with your team's id:

```
APPLE_TEAM_ID=ABCDE12345
```

If the bundle identifier `dev.stegmeyer.hootshelf` is taken for your team,
change `ios.bundleIdentifier` in `app.config.ts`. Then connect your iPhone and,
in `apps/mobile`, build and install a Release build, which carries its own
JavaScript and so runs without your Mac:

```sh
LANG=en_US.UTF-8 pnpm exec expo prebuild --platform ios --clean
pnpm exec xcodebuild -workspace ios/Hootshelf.xcworkspace -scheme Hootshelf \
  -configuration Release -destination 'platform=iOS,name=My iPhone' \
  -derivedDataPath ios/build -allowProvisioningUpdates
xcrun devicectl device install app --device 'My iPhone' \
  ios/build/Build/Products/Release-iphoneos/Hootshelf.app
```

The first time, allow the developer in Settings → General → VPN & Device
Management.

For an App Store release, raise `version` in `app.config.ts`, archive the app
in `apps/mobile` and open the archive in Xcode's Organizer:

```sh
LANG=en_US.UTF-8 pnpm exec expo prebuild --platform ios --clean
pnpm exec xcodebuild archive -workspace ios/Hootshelf.xcworkspace -scheme Hootshelf \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath ios/build/Hootshelf.xcarchive -allowProvisioningUpdates
open ios/build/Hootshelf.xcarchive
```

There, Validate App checks the build against App Store Connect and Distribute
App uploads it to TestFlight, raising the build number where an upload of the
same version already has it.

### Android

Download the APK from the latest
[release](https://github.com/mstegmeyer/hootshelf/releases) on the phone and
open it. Android asks once whether the browser may install apps. A later
release installs over the one you have and keeps its data.

To build the app yourself you need JDK 17 and the Android SDK, with
`JAVA_HOME` and `ANDROID_HOME` pointing to them. The `android` folder is
generated from `apps/mobile/app.config.ts` and not committed. To build the app
and start it in a running emulator:

```sh
pnpm --filter @hootshelf/mobile android
```

In the emulator, `http://10.0.2.2:3000` reaches a server on the same computer.
The emulator's camera shows a test scene, so scanning only works on a device.

For an APK that carries its own JavaScript and so runs without your computer,
in `apps/mobile`:

```sh
pnpm exec expo prebuild --platform android --no-install
cd android
pnpm exec ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

That APK is signed with Android's debug key. For a release, push a tag that
starts with `v`: GitHub builds the APK, signs it and attaches it to the tag's
release. The key comes from two repository secrets, `ANDROID_KEYSTORE` (a
PKCS12 keystore, base64-encoded) and `ANDROID_KEYSTORE_PASSWORD`. Keep the
keystore: Android installs a new version over an old one only when both are
signed with the same key.

## Project structure

```
apps/server       Hono API, Better Auth, Drizzle schema and migrations (SQLite)
apps/web          React single-page app (Vite, TanStack Router and Query, Tailwind)
apps/mobile       iPhone and Android app (React Native on Expo) with the library offline
packages/locales  Translations shared by the web app and the phone apps
e2e               Playwright end-to-end tests
docs/design       Exported design boards, the visual reference for both apps
```

The logo is `apps/web/public/favicon.svg`. The app icon is
`docs/design/app-icon.svg`, exported to `apps/mobile/assets/icon.png` as a
1024-pixel PNG without transparency.

## Support

Hootshelf is free. If it is useful to you, you can support its development
through [GitHub Sponsors](https://github.com/sponsors/mstegmeyer) or with a
tip in the iOS and Android apps, under "Support Hootshelf" in the account
menu.

A book on your wishlist links to a page on stegmeyer.dev with links to several
bookshops; purchases through some of them earn the developer a commission.
`BUY_LINK=off` removes the link.

## Licence

[GNU Affero General Public License v3.0](LICENSE).
