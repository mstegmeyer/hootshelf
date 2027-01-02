# Phone app (`apps/mobile`)

React Native on Expo with Expo Router, for iPhone and Android. Every decided behaviour is in `PLAN.md`; how a workaround works is in a comment next to it.

## Screens

- Routes are files in `src/app/`; a feature's screens and components go in `src/features/<feature>/`.
- All interface text goes through i18next and lives in `packages/locales`; the rules are in the root `CLAUDE.md`.
- Use the system's controls (tab bar, navigation bar, sheets) where the platform has one. Navigation bar buttons are `Toolbar` from `src/features/shell/toolbar`, menus of actions `showActionMenu` from `src/features/shell/action-menu`. A choice between values is no menu: use `SegmentedControl` for a few short ones, else a sheet through `usePickSheet`, both in `src/features/shell/`.
- An Android difference goes behind `process.env.EXPO_OS` or into a `.android.ts(x)` file next to the shared one. Import such a pair without a file extension, or Metro skips the Android file.
- Android draws its navigation bar over the app. A page that covers the tab bar scrolls in `PageScroll`, or `ModalScroll` with text fields; a sheet uses `SheetContent`, or adds `useSheetBottom()` to its padding (all in `src/features/shell/`). A list that fills a sheet ends with the safe area's bottom, on iOS too.
- On Android a page with text fields takes `useAboveKeyboard()` or `useCoveredHeight()`, both in `src/features/shell/above-keyboard.ts`: `automaticallyAdjustKeyboardInsets` is for iOS alone.
- The outermost view of a `formSheet` that holds a list needs `collapsable={false}`, or iOS takes the list for the sheet and gives it no height.
- Wrap what is dragged inside a sheet in `TouchHold` from `src/features/shell/touch-hold`, as `ReaderSlider` does, or the drag moves the sheet.

### Larger screens

- A screen takes its width from `usePaneWidth()`, never from `useWindowDimensions` (which is fine for `fontScale`). The widths at which screens change shape are in `src/features/shell/layout.ts`.
- A tab's first screen wraps its list in `TwoPane`, and a list opens a book with `openBook` from `src/features/shell/chosen-book.ts`, which shows it beside the list or pushes its page.
- A list beside a book always has a set width: with `flex: 1` a folded iPhone Duo keeps the width from before.
- Other screens and sheets put `readableColumn` on their content.
- The iPhone Duo has its tab bar and clock at the window's side. `sideSpace` in `src/features/shell/side-space.tsx` keeps pages clear of them; a `formSheet` that does not use `SheetContent` adds `useSheetSides()` to its padding, and a `fullScreenModal` heeds the safe area's sides itself (`useCardSides` for a card on it).

### Colours

- The app follows the device's light or dark appearance. Colours and the title font are defined in `src/theme.ts`; components take colours from `useColors()` in `src/use-colors.ts`.
- A title with a line height takes `titleFont` from `src/features/shell/title-font.ts`, or Android cuts off the tails of its letters.
- Use `lightColors` and `darkColors` directly only where a colour must not change, as in the reader's themes (`src/features/shell/palette.ts`) and `app.config.ts`.
- Build styles that use colours with `themed((colors) => StyleSheet.create(...))` at module level and pick them in the component with `useThemed(...)`.
- Text on an accent or danger fill is `onAccent`, on an ink fill `onInk`. `white` stays white in both appearances (covers, the scanner).

- Tab pages and sheets stand on `surface`, pages over the tabs on `ground`. A card takes `useCard()` from `src/features/shell/card.ts`, and corners come from `corners` in `src/theme.ts`.
- The colour around a book is `roomOf(coverAddress)` from `src/features/shell/room.ts`, with white text on it.

### Parts to use

- A cover that opens its book is a `CoverLink`; anything else calls `openBook`.
- A date that can be changed is a `DateChip`, a detail an `EditRow`. Today's date comes from `useToday()`, so that it changes at midnight.
- Only `useFinish` marks a book as read.
- No `transition` on covers in Android: expo-image loses a picture that arrives during a fade.

## Local data (`src/data/`)

- `src/data/` is plain TypeScript without Expo, React Native or React imports, tested on Node. It holds the copy of the library (filled by `POST /api/v1/sync/pull`), the read queries and the queue of offline changes.
- Screens read only from the local copy (`useLocalData` with a `src/data` query), change data offline only through `src/data/queue.ts`, and refresh only through `refresh()` in `src/features/sync/refresh.ts`. Calls that need the server use the typed client from `src/data/api.ts`.
- A read query returns exactly what the matching API route returns and has a parity test against the real server (helpers in `src/data/test/fixture.ts`). When a rule changes, change the server and the phone in the same commit.
- Tables only the phone knows are `keptTables` in `src/data/schema.ts`: they survive app updates and are emptied when signing out. Changing their columns is a new step at the end of `keptMigrations`, with its SQL written out; a step that shipped never changes.
- Import Drizzle's driver from `drizzle-orm/expo-sqlite/driver`, never from the package's index.
- Hermes has no `toSorted`, `structuredClone`, `Intl.Segmenter` or `crypto.randomUUID` (use `expo-crypto`). `fetch` takes files only as `File` objects of `expo-file-system`.

### Older servers

From 1.0.0 on, every 1.x app works with every 1.x server, because phones update by themselves and servers do not. `older-server.test.ts` checks it in CI against the server of 1.0.0.

- After raising `syncFormat`, keep taking the older formats down to the one of 1.0.0, both in `sync.ts` and in `src/features/connect/server.ts`. Hide what the server does not have, and load the tables again once it offers a newer format.
- A field added to an answer after 1.0.0 may be missing, although the typed client says it is always there.
- A server newer than the app may name a catalogue the app does not know. Show sources only through `sourceNames` in `src/features/books/source-names.ts`.
- When the app must not send something to an older server, hold back only that action, by a flag in `capabilities` of `GET /instance`. Never raise the format for it, as format 8 did.

### Queue of offline changes

- `queue.ts` makes changes, `queue-send.ts` is what a sync run does to them, `queue-list.ts` lists, retries and discards them for the interface.
- A change is kept as an intent, typed per kind in `queue-types.ts`, never as a request: `sync.ts` makes the API call when sending, so that changes queued before an app update survive a renamed route. `apply.ts` applies an intent to the local copy as the server would.
- A change names the waiting change it builds on (`dependsOn`). When that one is refused or discarded, those that build on it are refused unsent.
- Only the API accepts or refuses a change. Any other answer (a proxy's, a login page's) and any error that may pass (5xx, 408, 429, a 403 other than `demo_locked`) holds it and those after it back for a retry, while the run still pulls.
- After `stuckAfter` failures a held change shows in "Not sent", where it can be discarded.
- Subscribers hear once per run, after the pull's transaction.

### Progress and positions

- Progress from the reader and the player goes only through `logPageReached` and `logTimeReached` in `queue.ts`, never through `saveChange`. They run all the time, so they tell no subscribers and start no refresh: `sendLogged` in `src/features/reading/tracking.ts` does both on closing, on going to the background and when the player pauses or is moved.
- They keep one waiting `automatic` change per day's entry and rewrite it only while no run is sending it. A refused one is dropped instead of listed under "Not sent".
- Whether an entry counts is `raisesProgress` in `packages/core`, shared with the server.
- Reading positions are in `positions.ts`, outside the queue, and belong to the signed-in person alone: save with `savePosition`, open at `positionToOpen`; `refresh()` exchanges them.

## Downloads (`src/features/downloads/`)

- Book files on the device go only through this folder (`downloadedFileUri`, `startDownload`, `useDownloadProgress`). Which files come and go by themselves is decided in `src/data/downloads.ts`.
- Transfers run in the background through `modules/background-download`. A piece lands at its destination whole, and a job keeps its `JobMeta`, with which the next launch takes it up.
- An audiobook is one `download` row and a folder `downloads/<fileId>/` with a file per track (`trackUri`), filled as `<fileId>.part` and renamed when complete. Whether a track plays from there or from the server is decided in `src/data/track-source.ts`.
- The folders `downloads` and `thumbnails` stay out of backups: `modules/backup-exclusion` on iOS, `plugins/downloads-out-of-backup.ts` on Android. A new folder of files that can be fetched again needs both.

## Audiobook player (`src/features/player/`)

- One player is held by `player-session.ts` (`openPlayer`, `closePlayer`); the screens, the mini player and the car all talk to it. Only `player-engine.ts` imports `expo-audio`.
- Its rules are in `src/data/player-rules.ts`, the settings of You > Listening in `src/data/player-settings.ts`, changed only through `changePlayerSettings` in `settings.ts`. The car's native code gets the skip lengths with the playback state.
- Going back after a pause is `afterPause` in `player-session.ts`: only the end of a pause goes back, never a wait for the connection, and what is saved and logged is `placeHeard`.
- The sleep timer fades the sound with every report of the engine (`fadeOut` in `player-session.ts`), because no timer can be relied on while the app is not in front. Whatever starts playing or sets the timer brings it back with `fullVolume`.
- Shaking comes from `modules/shake` through `shaking.ts`; what counts as a shake is in `src/data/shake.ts`. `expo-sensors` would not do: on Android it stops as soon as the app is not in front, and it adds a permission the person has to grant.
- A screen that scrolls under the mini player leaves room below its last row with `usePageEnd()`.
- CarPlay and Android Auto go through `src/features/car/` and `modules/car-audio`; what they list and how chapters skip is in `src/data/car-library.ts`. `index.js` starts the bridge before Expo Router, so that a cold launch from the car works. While the iPhone is locked, React Native's timers of up to a second stand still in CarPlay, and Android runs none while the app is not in front; what playback waits for there uses `after` from `src/features/player/after.ts`.

## Reader (`src/features/reader/`)

- EPUBs and PDFs open in the same full-screen route `/read`; its sheets reach it through `reader-session.ts`.
- `react-native-readium` is imported only by `engine.tsx` (EPUBs) and `pdf-engine.android.tsx`, the iOS PDF view (`modules/pdf-reader`) only through `pdf-engine.tsx`.
- `selectionActions` only add "Highlight" and "Note": the patch keeps the platform's own entries beside them on iOS, and on Android, where the list replaces the menu, `highlights.tsx` names Copy, Share and Select all too.
- An EPUB's pages are counted by its text as on the web (`epub-place.ts` in `packages/core`), never by Readium's total. The text of a page arrives a moment after its place: until then `src/data/counted-screen.ts` estimates, and only the counted page is logged.
- Page maths is in `src/data/pages.ts` and `src/data/pdf-pages.ts` (a PDF's locator is its page index as text), settings in `src/data/reader-settings.ts`, "Just looking" answers in `src/data/reader-question.ts`.
- The number of pages side by side is `readerColumns` in `src/features/shell/layout.ts`, which the footer has to agree with.
- A move that the reader did not announce and that lands more than three screens away is a jump with a way back, not a page turn, and logs no progress (`moves.ts`).
- A system control such as a switch on a sheet over an open book goes in `ReaderAppearance`, or iOS draws it for the device's appearance instead of the reader's theme.
- The controls are drawn on `Glass` in `controls.tsx`. Under a screen reader they stay shown, and VoiceOver's two-finger escape closes the reader.
- `react-native-readium` is patched (`patches/` in the repository's root); what the patch does is told in `engine.tsx`, `pdf-engine.android.tsx` and the patch's own "Hootshelf:" comments. Upgrading the package means redoing the patch with `pnpm patch`. `react-native-screens` is patched too, for the status bar after a sheet over the reader is swiped away.

## Native code

- Local native modules live in `modules/`, config plugins in `plugins/`. `ios/` and `android/` are generated by `expo prebuild` and not committed: put every native setting into `app.config.ts` or a plugin, so that `expo prebuild --clean` alone builds.
- A native rebuild is needed only after adding a native library or module, or changing native code, `app.config.ts` or a file in `plugins/`.
- Run native commands through `pnpm exec`, or Gradle and Xcode find no `node`; CocoaPods also needs `LANG=en_US.UTF-8`.

### Running it

- `CONTRIBUTING.md` has the setup for both platforms, device builds and release APKs. `pnpm --filter @hootshelf/mobile ios` or `android` builds, installs and starts the app; an emulator reaches this computer at `10.0.2.2`.
- Test on a simulator device of your own, against a server on a spare port with a temporary `DATA_DIR`.
- Where the terminal may not control the Simulator, build the generated workspace with `xcodebuild`, start the app with `xcrun simctl launch` and serve the JavaScript with `pnpm --filter @hootshelf/mobile start`. Sign ad hoc (`CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES`), or the keychain refuses `expo-secure-store`.
- Android release builds shrink with R8: check a change to the reader's native side in a release APK too.

## Type checks and tests

- `pnpm typecheck` runs `tsconfig.json` (the app) and `tsconfig.node.json` (`src/data`, `plugins` and the files it names).
- A test outside `src/data` and `plugins` runs only when `vitest.config.mts` lists it.
