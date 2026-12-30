# Contributing

User documentation is in the [wiki](https://github.com/mstegmeyer/hootshelf/wiki),
written in `wiki/` and published when a version is tagged (`wiki.yml`).

What you contribute is licensed like the rest of Hootshelf: under the
[AGPL-3.0](LICENSE) with the [additional permission](LICENSE-EXCEPTION.md) for
Google's Android libraries and app stores.

## Setup

You need [pnpm](https://pnpm.io) 12.18.0 and nothing else: pnpm downloads the
Node.js version pinned in `package.json` (`devEngines.runtime`, currently
26.15.0) during `pnpm install` and runs every script with it. CI and the Docker
image use the same version. Run tools through pnpm (`pnpm exec node …`), not a
globally installed Node.

```sh
pnpm install
pnpm dev          # API on :3000, web app on :5173 with hot reload
```

## Commands

| Command                 | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `pnpm dev`              | Server and web app in watch mode; Vite proxies `/api` to the server |
| `pnpm build`            | Production build of the server bundle and the web app               |
| `pnpm lint`             | Biome lint and format check (`pnpm format` fixes)                   |
| `pnpm typecheck`        | TypeScript in every package                                         |
| `pnpm test`             | Vitest unit and integration tests                                   |
| `pnpm e2e`              | Builds, then runs Playwright against the production server          |
| `pnpm screenshots`      | Builds, then retakes the web app's screenshots                      |
| `pnpm db:generate`      | Generates a migration after changing `apps/server/src/db/schema.ts` |
| `pnpm openapi:snapshot` | Updates `apps/server/openapi.json` after changing the API           |
| `pnpm third-party`      | Updates the lists of [third-party software](#third-party-software)  |

Before the first `pnpm e2e`, install the browsers:
`pnpm --filter @hootshelf/e2e exec playwright install chromium webkit`.

`pnpm screenshots` starts a server with `DEMO=on` and writes the web app's
pictures to `wiki/images`, used by the README and the wiki. The demo takes the
covers from the catalogues, so it needs the network. The phone apps'
screenshots (`wiki/images/app-*.webp`) are taken in the iOS Simulator and the
Android emulator, signed in to a `DEMO=on` server as `mara@example.com`.

The API is described by OpenAPI at `/api/v1/openapi.json`.

## Project structure

```
apps/server       Hono API, Better Auth, Drizzle schema and migrations (SQLite)
apps/web          React single-page app (Vite, TanStack Router and Query, Tailwind)
apps/mobile       iPhone and Android app (React Native on Expo) with the library offline
packages/core     Pure rules shared by the server and the apps
packages/locales  Translations shared by the web app and the phone apps
packages/queries  Database queries shared by the server and the phone apps
e2e               Playwright end-to-end tests
```

The logo is `apps/web/public/favicon.svg`. The app icon is
`apps/mobile/assets/icon.svg`, exported to `apps/mobile/assets/icon.png` as a
1024-pixel PNG without transparency.

## Phone apps

`apps/mobile` is built with React Native on Expo. Its decided behaviour is in
[apps/mobile/PLAN.md](apps/mobile/PLAN.md).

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

To put a build on your own iPhone, sign it with your Apple developer team (a
free Apple account works for personal use). Create `apps/mobile/.env.local`,
which git ignores, with your team's id:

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

### Android

You need JDK 17 and the Android SDK, with `JAVA_HOME` and `ANDROID_HOME`
pointing to them. The `android` folder is generated from
`apps/mobile/app.config.ts` and not committed. To build the app and start it in
a running emulator:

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

That APK is signed with Android's debug key.

## Third-party software

[THIRD-PARTY.md](THIRD-PARTY.md) and the "Open-source software" pages in the
apps list what Hootshelf contains that others made. `pnpm third-party` writes
them from the real builds, and CI fails when a dependency was added or removed,
or its licence changed. Then write the part that changed again and commit it:

```sh
pnpm third-party web server
```

The phone apps' parts, `ios` and `android`, read the generated native projects,
so run `expo prebuild` for the platform first, as described above (for `ios`
without `--no-install`). `ios` needs a Mac.

The command stops at a licence that nobody has compared with AGPL-3.0 yet, and
at software that does not say its licence. Look it up in the project itself and
add it to `third-party/known.mjs`.

## Releases

A pull request that changes something for the people who use Hootshelf adds it to
the next version in [CHANGELOG.md](CHANGELOG.md). The first one after a release
starts that section, with the next minor version as its number:

- Use the headings that apply: "Before you update", "Highlights", "Fixed" and
  "Good to know". Leave out dependency updates and internal changes.
- Keep each change to one short line, and put related ones together. How it
  works belongs in the wiki.
- "App stores: English" and "App stores: Deutsch" say what is new for people
  with the phone apps, in plain text of at most 500 characters each. Both
  stores get the same text, so name neither iPhone nor Android: Apple's review
  guideline 2.3.10 forbids other platforms. Leave both out if they notice
  nothing.

Before a release, compare the section with the pull requests since the last one
and add what is missing. Then pick a commit of `main` that has this section and
that CI has passed on. This command tells you, and needs the GitHub CLI signed
in:

```sh
pnpm exec node scripts/release-gate.mjs origin/main
```

Publish a release on GitHub with a new tag such as `v1.1.0` on that commit. This
puts the changelog's part above the list of pull requests:

```sh
gh release create v1.1.0 --target <full commit SHA> --generate-notes \
  --notes "$(pnpm --silent release-notes v1.1.0)"
```

The tag is the version, and the builds take theirs from it. Its push starts
`release.yml`, which asks for CI's result once more, checks that the changelog
has the version, and then calls these, each only when the one before succeeded:

1. `docker.yml` publishes the server's image to the GitHub Container Registry
   and Docker Hub.
2. `android.yml` signs the APK, attaches it to the release and uploads the app
   to Google Play, while `testflight.yml` uploads the iPhone app to App Store
   Connect.
3. `wiki.yml` publishes the wiki.

If CI has not passed on the tagged commit, only the release page that you made
yourself is out. When CI only has to finish or run again, wait until it is green
and choose "Re-run failed jobs" in the release's run. When the commit needs a
fix, delete the release and its tag, and tag the fixed commit.

A server built from the source reports the version `dev`, an app built
locally `0.0.0`. Other app builds in CI get the patch after the newest
release (`scripts/app-version.mjs`).

### Android

The key comes from two repository secrets, `ANDROID_KEYSTORE` (a PKCS12
keystore, base64-encoded) and `ANDROID_KEYSTORE_PASSWORD`. Keep the keystore:
Android installs a new version over an old one only when both are signed with
the same key.

### Google Play

`android.yml` uploads the app as a bundle to the internal testers, with the
changelog's texts as release notes. From there,
promote it to the other testers or to everyone in the Play Console. The upload
needs the repository secret `PLAY_SERVICE_ACCOUNT`, the JSON key of a Google
Cloud service account that the Play Console lets release to testing tracks.
Without it, and for a prerelease such as `v1.0.0-rc.1`, the upload is skipped;
the signed bundle is in the run's artifact `play-bundle` either way.

An upload cancels a review that Google has not finished. So before you tag a
release, look at the publishing overview in the Play Console. If something is in
review, hold the upload back:

```sh
gh variable set PLAY_UPLOAD --body off
```

Once the review is over, set it to `on` again, and rerun the job
"android / play" of the release's run.

### App Store

`testflight.yml` archives the app and has Xcode sign and upload it with an App
Store Connect API key. The build's number is the time of the build, because App
Store Connect takes only a higher one than the last, so upload only through it.
Started by hand on a branch, it uploads a build for TestFlight's internal
testers only.

After it, the job `whats-new` of `release.yml` opens the version's page in App
Store Connect and enters the changelog's texts as "What's New", those of
versions that were never submitted included. Choosing the build and submitting
stay manual. While an earlier version is in review, the job only warns: run it
again once that version is out.

Both need four repository secrets:

- `APP_STORE_CONNECT_KEY`: the contents of the key's `.p8` file. Create the
  key in App Store Connect under Users and Access → Integrations with the
  Admin role, which Xcode's cloud signing needs.
- `APP_STORE_CONNECT_KEY_ID` and `APP_STORE_CONNECT_ISSUER_ID`: shown with the
  key.
- `APPLE_TEAM_ID`: your team id, as in `apps/mobile/.env.local`.

A build started by hand carries the patch after the newest release, because
App Store Connect takes no builds of a version that is out.

#### Notes for App Review

The reviewers sign in to a public demo (see the wiki's
[Public demo](https://github.com/mstegmeyer/hootshelf/wiki/Public-Demo)).
Give them the address of the demo and an admin login:

```
Server: https://demo.example.net
Email: mara@example.com
Password: hootshelf
```

Add that the server resets every 4 hours, so data they create disappears.
