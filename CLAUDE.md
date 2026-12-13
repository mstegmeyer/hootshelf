# Hootshelf

Household book library: Hono API + React SPA in a pnpm monorepo. See README.md
for setup.

## Commands

Everything runs through pnpm, which also provides the pinned Node runtime.

- `pnpm dev` · `pnpm build` · `pnpm lint` (`pnpm format` to fix) · `pnpm typecheck` · `pnpm test` · `pnpm e2e`
- `pnpm db:generate` after editing `apps/server/src/db/schema.ts`; commit the generated SQL in `apps/server/drizzle/`. Migrations run on server start. A migration on main never changes, since databases that ran it skip it: fix it with a new one. CI checks this, and `apps/server/src/db/schema.test.ts` checks that the migrations build what `schema.ts` describes.
- Run one server test file: `pnpm --filter @hootshelf/server exec vitest run src/features/users`

## Server (`apps/server`)

- One folder per feature: `src/features/<feature>/` with `routes.ts`, `service.ts` and `<feature>.test.ts`. Copy `src/features/users/`.
- Mount the feature's router with one line in `src/features/index.ts`. Everything mounted there is under `/api/v1` and requires a signed-in user (`c.var.user`); use `requireAdmin` from `src/api/guards.ts` for admin-only routes.
- Routes use `createRouter()` from `src/api/router.ts` and `createRoute` from `@hono/zod-openapi`, chained so the web client gets their types. Use `json()` and `errors` from `src/api/openapi.ts` for responses.
- Services take `db` (and `auth` when needed) as arguments; read them from `c.var` in the route.
- Errors: throw `new ApiError(status, code, message)`; every `/api/v1` error is `{ error: { code, message } }`. Zod validation failures become 400 `validation_failed` automatically.
- Lists use cursor pagination: query `PaginationQuery` (`?cursor=&limit=`), response `page(Item)` = `{ items, nextCursor }`, built with `toPage` and `decodeCursor` from `src/api/pagination.ts`.
- Schema conventions: text UUID ids, integer millisecond timestamps (also in API responses), dates as `YYYY-MM-DD` text. Foreign keys restrict deletes except for pure children, so delete dependants deliberately in service code.
- Imports use explicit `.ts` extensions (Node runs the sources directly in dev). Runtime libraries are devDependencies because production uses the bundle in `dist/`; only native modules belong in `dependencies` and in `external` of `rolldown.config.ts`.
- Tests: `createTestApp()` from `src/test/app.ts` gives an app on an empty temporary database plus `request`, `setupAdmin` (returns a bearer token) and `signIn`.

## Web (`apps/web`)

- Routes are files in `src/routes/` (TanStack Router; `routeTree.gen.ts` is generated, not committed). Signed-in pages go under `src/routes/_app/`. Put the feature's components and queries in `src/features/<feature>/`.
- Logic outside components gets a unit test next to it, `<name>.test.ts` (Vitest in Node, time zone Europe/Berlin). Screens are tested end to end in `e2e`.
- Call the API with `api` and `unwrap` from `src/lib/api.ts` (typed from the server's routes) inside TanStack Query.
- All interface text goes through `react-i18next`. One file per feature and language, in the package `packages/locales` that the mobile app shares: `src/en/<feature>.ts` (source, declares its namespace type, see `users.ts`) and `src/de/<feature>.ts` (`satisfies Translation<"<feature>">`). Add each new file to `packages/locales/src/index.ts`; a test fails when one is missing. Never put strings for your feature in another feature's file.
- Format dates and numbers with `useFormat()` from `src/lib/format.ts`.
- Use the Tailwind tokens from `src/styles.css` and the primitives in `src/components/ui/`. The visual spec is `docs/design/*.dc.html`.

## Mobile (`apps/mobile`)

React Native on Expo with Expo Router, for iPhone and Android. Every decided behaviour is in `docs/mobile-app-plan.md`.

- Routes are files in `src/app/`; a feature's screens and components go in `src/features/<feature>/`, as in the web app. Texts come from `packages/locales` through i18next; never literal interface text in components. Colours and the title font are in `src/theme.ts`; use the system's controls (tab bar, navigation bar, sheets) where the platform has one.
- An Android difference goes behind `process.env.EXPO_OS` or into a `.android.tsx` file next to the shared one. Import such a pair without a file extension, or Metro skips the Android file. Navigation bar buttons are `Toolbar` from `src/features/shell/toolbar`, choice menus `showActionMenu` from `src/features/shell/action-menu`; both hide the difference.
- Larger screens: a screen takes its width from `usePaneWidth()`, never from `useWindowDimensions`, and the widths at which screens change shape are in `src/features/shell/layout.ts`. A tab's first screen wraps its list in `TwoPane`, and a list opens a book with `openBook` from `src/features/shell/chosen-book.ts`, which shows it beside the list or pushes its page. Other screens and sheets put `readableColumn` on their content.
- `src/data/` is plain TypeScript with no Expo, React Native or React imports, tested on Node. It holds the phone's copy of the library (filled by `POST /api/v1/sync/pull`), the read queries and the queue of changes made offline.
- Tables only the phone knows are `keptTables` in `src/data/schema.ts`: they survive app updates and are emptied when signing out; changing their columns needs a migration.
- Reading positions are in `src/data/positions.ts`, outside the queue: save with `savePosition`, open at `positionToOpen`; `refresh()` exchanges them with `syncPositions`. They are the signed-in person's alone.
- E-book files on the device go only through `src/features/downloads/` (`downloadedFileUri`, `startDownload`, `useDownloadProgress`); which files come and go by themselves is decided in `src/data/downloads.ts`. The folder `ebooks` is kept out of backups by the local module `modules/backup-exclusion` (iOS) and the backup rules in `app.config.ts` (Android). Local native modules live in `apps/mobile/modules/`; adding one needs a native rebuild. An update of a file already on the device runs without a progress display, and `cancelDownload` then only stops the transfer and keeps the copy. While a first download runs, "Read" stays in place, disabled, with "Cancel" beside it.
- The e-book reader is `src/features/reader/` (iOS only so far): `/read` is a full-screen route and its sheets (`reader-contents`, `reader-search`, `reader-look`) reach it through `reader-session.ts`. Only `engine.tsx` imports `react-native-readium`; `engine.android.tsx` does not, and `apps/mobile/package.json` leaves the wrapper and Nitro out of Android's autolinking. Never pass `selectionActions`: without it the system menu with Look Up stays. Page maths is in `src/data/pages.ts`, reader settings in `src/data/reader-settings.ts`. The reader's controls are drawn on the system's glass (`Glass` in `controls.tsx`, from `expo-glass-effect`, a direct dependency; a plain translucent view where the system has none). Under a screen reader the controls stay shown and VoiceOver's two-finger escape closes the reader.
- PDFs open in the same reader through `pdf-engine.tsx`, the only importer of `pdf-view.tsx`, the native view of the local module `modules/pdf-reader` (Swift, PDFKit, iOS only); `pdf-engine.android.tsx` does not import it. The view pages with its own `UIPageViewController` of spreads, because PDFKit's page view controller mode cannot show two pages; search runs `findString` on a second copy of the document off the main thread; Look Up in the selection menu needs the `PDFView` delegate's `pdfViewParentViewController()`. A PDF's locator is its page index as text, and `onReady` passes its page count, which becomes the session's `pageCount`; page maths is in `src/data/pdf-pages.ts`.
- The reader's "Automatic" theme reads the device's appearance, so iOS must not be forced light in Info.plist: `ios.userInterfaceStyle` is `automatic` in `app.config.ts` and the app holds its own windows light with `Appearance.setColorScheme("light")` in `src/app/_layout.tsx`. Do not "fix" either back, or Automatic never turns dark.
- Progress from the e-book reader goes only through `logPageReached` in `src/data/queue.ts`, never `saveChange`: it runs on every page turn, so it tells no subscribers and starts no refresh (the reader does both when it closes or goes to the background). It keeps one waiting change per day's entry, marked `automatic` in its `body` and `refs`, and rewrites that change's page only while its `attempts` is 0, since a run may already be sending it. Its rule is `raisesProgress` in `src/data/auto-progress.ts`, mirrored by `addProgress` with `automatic` on the server; `sync.ts` drops a refused automatic change instead of listing it under "Not sent". "Just looking" answers are `setting` rows (`src/data/reader-question.ts`).
- `react-native-readium` is patched (`patches/react-native-readium@5.3.0.patch`): no position label of its own, only the left and right edges turn pages, middle taps and the visible range go to JavaScript through the local module `modules/reader-support`, the page knows Literata, and the generated native view gets its own default props (RN 0.88 asserts in debug builds). Upgrading the wrapper means redoing the patch with `pnpm patch`. The Podfile's Readium steps are written by `withReadiumPods` in `app.config.ts`, so `expo prebuild --clean` alone builds.
- Every read query in `src/data/` returns exactly what the matching API route returns and has a parity test against the real server (helpers in `src/data/test/fixture.ts`). When a server rule that a query mirrors changes, change both in the same commit. When the server gains a table or column, the sync feature's guard test asks whether phones get it.
- Screens read only from the local copy (`useLocalData` with a `src/data` query), change data offline only through `src/data/queue.ts`, and refresh only through `refresh()` in `src/features/sync/refresh.ts`. Calls that need the server use the typed client from `src/data/api.ts`.
- Import Drizzle's driver from `drizzle-orm/expo-sqlite/driver`: the package's index needs a peer that `pnpm-workspace.yaml` removes to keep React Native out of the server's install. Hermes has no `crypto.randomUUID` (use expo-crypto), and `fetch` takes files only as expo-file-system `File` objects.
- `tsconfig.json` covers the app, `tsconfig.node.json` covers `src/data`; `pnpm typecheck` runs both.
- Running it on iOS: `ios/` is generated by `expo prebuild` and not committed. The Apple team id for device builds is `APPLE_TEAM_ID` in the git-ignored `apps/mobile/.env.local`. Native commands need `LANG=en_US.UTF-8` (CocoaPods) and must run through `pnpm exec` so Node is on the PATH. `pnpm --filter @hootshelf/mobile ios` builds and starts everything; where the terminal may not control the Simulator, build the generated workspace with `xcodebuild`, signed ad hoc (`CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES`), or the keychain refuses expo-secure-store, start the app with `xcrun simctl launch`, and serve the JavaScript with `pnpm --filter @hootshelf/mobile start`. A native rebuild is needed only after adding a native library or changing `app.config.ts`. Test on a simulator device of your own against a server on a spare port with a temporary `DATA_DIR`.
- Running it on Android: needs `JAVA_HOME` (JDK 17) and `ANDROID_HOME`; `android/` is generated and not committed. `pnpm --filter @hootshelf/mobile android` builds, installs and starts the app in a running emulator, which reaches this computer at `10.0.2.2`. By hand: `expo prebuild --platform android --no-install`, then in `android/` run `pnpm exec ./gradlew assembleDebug` (or `assembleRelease` for an APK that carries its JavaScript); without `pnpm exec` Gradle finds no `node`.

## End-to-end tests (`e2e`)

- Import `test` from `e2e/fixtures.ts`: each test gets its own production server with an empty `DATA_DIR`, so tests must not depend on each other.
- `setupAdmin(page)` creates the admin through the API and leaves the page signed in; `createMember(page)` adds a member.
- Every spec runs in two projects: desktop Chromium and an iPhone-sized WebKit. Use role-based locators; hidden duplicates (sidebar vs. tab bar) are then ignored.
- `pnpm screenshots` retakes the README's screenshots (`e2e/screenshots/`, written to `docs/screenshots/`). It is not a test: it asks the real catalogues for covers. The phone apps' screenshots (`docs/screenshots/app-*.webp`) are taken by hand from the same demo library (`apps/server/src/features/demo/household.ts`). Run it after a change that shows on the Library, book, Reading, Statistics or Loans pages.

## Commits

Small logical commits with imperative subject lines. No AI attribution of any kind (no `Co-Authored-By`, no "Generated with" line).
