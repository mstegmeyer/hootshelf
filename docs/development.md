# Development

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

| Command            | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `pnpm dev`         | Server and web app in watch mode; Vite proxies `/api` to the server |
| `pnpm build`       | Production build of the server bundle and the web app               |
| `pnpm lint`        | Biome lint and format check (`pnpm format` fixes)                   |
| `pnpm typecheck`   | TypeScript in every package                                         |
| `pnpm test`        | Vitest unit and integration tests                                   |
| `pnpm e2e`         | Builds, then runs Playwright against the production server          |
| `pnpm screenshots` | Builds, then retakes the web app's screenshots                      |
| `pnpm db:generate` | Generates a migration after changing `apps/server/src/db/schema.ts` |

Before the first `pnpm e2e`, install the browsers:
`pnpm --filter @hootshelf/e2e exec playwright install chromium webkit`.

`pnpm screenshots` fills a fresh server with the made-up household from
`apps/server/src/features/demo/household.ts` and writes the pictures to
`docs/screenshots`, used by the README and the [tour](features.md). It takes
the covers from Open Library, so it needs the network. The phone apps'
screenshots (`docs/screenshots/app-*.webp`) are taken by hand from the same
household.

The API is described by OpenAPI at `/api/v1/openapi.json`.

## Project structure

```
apps/server       Hono API, Better Auth, Drizzle schema and migrations (SQLite)
apps/web          React single-page app (Vite, TanStack Router and Query, Tailwind)
apps/mobile       iPhone and Android app (React Native on Expo) with the library offline
packages/core     Pure rules shared by the server and the apps
packages/locales  Translations shared by the web app and the phone apps
e2e               Playwright end-to-end tests
docs/design       Exported design boards, the visual reference for both apps
```

The logo is `apps/web/public/favicon.svg`. The app icon is
`docs/design/app-icon.svg`, exported to `apps/mobile/assets/icon.png` as a
1024-pixel PNG without transparency.

## Phone apps

`apps/mobile` is built with React Native on Expo. Its decided behaviour is in
[mobile-app-plan.md](mobile-app-plan.md).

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

## Releases

### Android

Push a tag that starts with `v`: GitHub builds the APK, signs it and attaches
it to the tag's release. The key comes from two repository secrets,
`ANDROID_KEYSTORE` (a PKCS12 keystore, base64-encoded) and
`ANDROID_KEYSTORE_PASSWORD`. Keep the keystore: Android installs a new version
over an old one only when both are signed with the same key.

### App Store

Raise `version` in `app.config.ts`, archive the app in `apps/mobile` and open
the archive in Xcode's Organizer:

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
